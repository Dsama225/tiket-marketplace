/** Mot de passe fort : 8+ caractères, majuscule, chiffre, caractère spécial. */
export const STRONG_PASSWORD_REGEX = /^(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}$/;

export const STRONG_PASSWORD_HINT =
  "Au moins 8 caractères, une majuscule, un chiffre et un caractère spécial.";

export type PasswordChecks = {
  minLength: boolean;
  uppercase: boolean;
  digit: boolean;
  special: boolean;
  valid: boolean;
};

export function getPasswordChecks(password: string): PasswordChecks {
  const minLength = password.length >= 8;
  const uppercase = /[A-Z]/.test(password);
  const digit = /[0-9]/.test(password);
  const special = /[^A-Za-z0-9]/.test(password);
  return {
    minLength,
    uppercase,
    digit,
    special,
    valid: minLength && uppercase && digit && special,
  };
}

export function isStrongPassword(password: string): boolean {
  return STRONG_PASSWORD_REGEX.test(password);
}
