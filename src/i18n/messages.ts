/** The same shape as T, with every text widened to string. */
export type Messages<T> = { [K in keyof T]: T[K] extends string ? string : Messages<T[K]> };

/**
 * One feature's texts in both languages. Ukrainian is the source: English must have
 * exactly the same keys, so a missing or extra key fails the type check.
 */
export function messages<T extends object>(texts: { uk: T; en: Messages<NoInfer<T>> }) {
  return texts;
}
