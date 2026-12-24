/**
 * A value of any type as the text a message shows. The same as String(value), except that a plain object is shown as
 * its JSON instead of "[object Object]".
 */
export function shown(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value !== "object" || value === null) return String(value as number | boolean | bigint | null | undefined);
  const toString = (value as { toString?: unknown }).toString;
  return typeof toString === "function" && toString !== Object.prototype.toString ? (toString.call(value) as string) : JSON.stringify(value);
}
