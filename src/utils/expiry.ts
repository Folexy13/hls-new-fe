export const EXPIRY_ERROR = 'Expiry date must be in the future';

const pad = (value: number) => String(value).padStart(2, '0');

/** Today as YYYY-MM-DD on the user's own calendar. */
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** True when a product's expiry date is today or earlier. An empty date is not expired. */
export const isExpired = (value?: string | null) => Boolean(value) && String(value).slice(0, 10) <= today();

/** For forms: an unchanged date is allowed, so an expired product can still be corrected. */
export const isInvalidNewExpiry = (value?: string | null, saved?: string | null) =>
  isExpired(value) && String(value).slice(0, 10) !== String(saved ?? '').slice(0, 10);
