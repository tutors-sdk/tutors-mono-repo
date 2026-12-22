// The order Array.prototype.sort() gives strings when it has no compare function: by UTF-16 code unit, the same on
// every machine and in every locale ("B" before "a", "z" before "é"). The repository's checks, generated files and
// baselines are written in this order, so a sort that names its compare function keeps them byte for byte.
// localeCompare would not: it folds case and accents, and its result depends on the ICU data Node ships with.

/**
 * Compares two strings by UTF-16 code unit, for `.sort(byCodeUnit)`.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function byCodeUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
