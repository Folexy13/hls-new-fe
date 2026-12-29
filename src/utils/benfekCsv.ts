import * as z from 'zod';

const numberBetween = (required: string, min: number, max: number, message: string, whole = false) =>
  z.string().trim().min(1, { message: required }).refine((value) => {
    if (!value) return true; // already reported as missing
    return (whole ? /^\d+$/ : /^\d+(\.\d+)?$/).test(value) && Number(value) >= min && Number(value) <= max;
  }, { message });

// Keep these limits in step with api/src/DTOs/benfek-details.dto.ts.
/** Rules shared by the single Add Benfek form and the bulk upload. */
export const benfekDetailsSchema = z.object({
  firstName: z.string().trim().min(2, { message: 'First name must be at least 2 characters.' }),
  lastName: z.string().trim().min(2, { message: 'Last name must be at least 2 characters.' }),
  email: z.string().trim().email({ message: 'Please enter a valid email address.' }),
  phone: z.string().trim().min(10, { message: 'Phone number must be at least 10 characters.' })
    .refine((value) => value.length < 10 || (/^\+?[\d\s()-]+$/.test(value) && /^\d{10,15}$/.test(value.replace(/\D/g, ''))), {
      message: 'Phone number must be 10 to 15 digits.',
    }),
  age: numberBetween('Age is required.', 1, 120, 'Age must be a whole number from 1 to 120.', true),
  gender: z.string().min(1, { message: 'Please select a gender.' }),
  weight: numberBetween('Weight is required.', 1, 500, 'Weight must be a number from 1 to 500 kg.'),
  height: numberBetween('Height is required.', 30, 280, 'Height must be a number from 30 to 280 cm.'),
  allergies: z.array(z.string()).optional(),
  scares: z.array(z.string()).optional(),
  familyCondition: z.array(z.string()).optional(),
  medications: z.array(z.string()).optional(),
  hasCurrentCondition: z.array(z.string()).optional(),
});

export type BenfekDetails = z.infer<typeof benfekDetailsSchema>;

export const REQUIRED_COLUMNS = ['firstName', 'lastName', 'email', 'phone', 'age', 'gender', 'weight', 'height'] as const;
export const HEALTH_COLUMNS = ['allergies', 'medications', 'currentConditions', 'familyCondition', 'scares'] as const;
export const MAX_BULK_ROWS = 200;

export type BulkRow = { line: number; name: string } & (
  | { details: BenfekDetails; error?: undefined }
  | { details?: undefined; error: string }
);

export type ParsedBenfekCsv = { rows: BulkRow[]; ignoredColumns: string[] };

const splitCsv = (text: string, delimiter: string): Array<{ line: number; cells: string[] }> => {
  const records: Array<{ line: number; cells: string[] }> = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(cell);
    if (cells.some((value) => value.trim())) records.push({ line: startLine, cells: cells.map((value) => value.trim()) });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '\n') line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (char === '"' && !cell.trim()) { cell = ''; quoted = true; }
    else if (char === delimiter) { cells.push(cell); cell = ''; }
    else if (char === '\n') { endRecord(); startLine = line; }
    else cell += char;
  }
  if (quoted) throw new Error(`The file has an unclosed quote in the row starting at line ${startLine}.`);
  endRecord();
  return records;
};

const columnKey = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** Reads and checks the whole file. Throws with a message for the user when the file itself cannot be used. */
export const parseBenfekCsv = (raw: string): ParsedBenfekCsv => {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  // Excel saves CSV files with semicolons in some regions.
  const firstLine = text.trimStart().split('\n', 1)[0];
  const delimiter = firstLine.includes(',') ? ',' : ';';
  const [header, ...records] = splitCsv(text, delimiter);
  if (!header) throw new Error('The file is empty.');

  const headerKeys = header.cells.map(columnKey);
  const known: string[] = [...REQUIRED_COLUMNS, ...HEALTH_COLUMNS];
  const missing = REQUIRED_COLUMNS.filter((name) => !headerKeys.includes(columnKey(name)));
  if (missing.length) throw new Error(`The file is missing these columns: ${missing.join(', ')}.`);
  if (!records.length) throw new Error('The file has column names but no Benfeks.');
  if (records.length > MAX_BULK_ROWS) throw new Error(`The file has ${records.length} Benfeks. Upload up to ${MAX_BULK_ROWS} at a time.`);

  const rows = records.map(({ line, cells }): BulkRow => {
    const get = (name: string) => cells[headerKeys.indexOf(columnKey(name))] ?? '';
    const list = (name: string) => get(name).split(/[;|,]/).map((item) => item.trim()).filter(Boolean);
    const name = `${get('firstName')} ${get('lastName')}`.trim() || get('email') || `Line ${line}`;
    if (cells.length > header.cells.length) {
      return { line, name, error: 'This row has more values than there are columns. Put quotes around values that contain a comma.' };
    }
    // Excel turns long numbers into 2.34803E+12, which loses digits.
    if (/^\d+(\.\d+)?e\+?\d+$/i.test(get('phone'))) {
      return { line, name, error: 'The phone number was changed by the spreadsheet app. Format the phone column as text and save again.' };
    }
    const gender = { m: 'male', male: 'male', f: 'female', female: 'female' }[get('gender').toLowerCase()];
    if (get('gender') && !gender) return { line, name, error: 'Gender must be male or female.' };
    const parsed = benfekDetailsSchema.safeParse({
      ...Object.fromEntries(REQUIRED_COLUMNS.map((column) => [column, get(column)])),
      gender: gender ?? '',
      allergies: list('allergies'),
      medications: list('medications'),
      hasCurrentCondition: list('currentConditions'),
      familyCondition: list('familyCondition'),
      scares: list('scares'),
    });
    if (parsed.success) return { line, name, details: parsed.data };
    const { error } = parsed as z.SafeParseError<unknown>;
    return { line, name, error: error.issues.map((issue) => issue.message).join(' ') };
  });

  return { rows, ignoredColumns: header.cells.filter((cell) => cell && !known.some((name) => columnKey(name) === columnKey(cell))) };
};
