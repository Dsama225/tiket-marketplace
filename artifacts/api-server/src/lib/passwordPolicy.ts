/** Mot de passe fort : 8+ caractères, majuscule, chiffre, caractère spécial. */
export const STRONG_PASSWORD_REGEX = /^(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}$/;

export const STRONG_PASSWORD_HINT =
  "Au moins 8 caractères, une majuscule, un chiffre et un caractère spécial.";

export function isStrongPassword(password: string): boolean {
  return STRONG_PASSWORD_REGEX.test(password);
}
