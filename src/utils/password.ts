export const PASSWORD_RULES =
  'Password must be at least 8 characters, with an uppercase letter, a lowercase letter, a number and a special character';

/** The same rules the server applies at sign-up and on password reset. */
export const isStrongPassword = (value: string) =>
  value.length >= 8 && /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>])/.test(value);
