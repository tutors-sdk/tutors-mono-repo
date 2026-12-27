/**
 * Compares two strings by UTF-16 code unit, the order sort() gives with no compare function. Student ids, lab steps
 * and dates keep the order they have always had, the same in every locale, unlike localeCompare.
 */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
