/** A small in-memory `course_gists` and `tutors-connect-users`, for the snippet routes' tests. */
type Row = Record<string, unknown>;

export function fakeSnippetDb({ failInsert = false, failSelect = false, failCount = false } = {}) {
  const rows: Row[] = [];
  const users: Row[] = [{ github_id: "student", avatar_url: "https://avatars.test/student.png" }];
  let next = 0;
  const query = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let mode: "rows" | "count" | "insert" = "rows";
    let inserted: Row | null = null;
    const source = () => (table === "course_gists" ? rows : users);
    const run = () => {
      const found = source().filter((row) => filters.every((f) => f(row)));
      if (mode === "insert") {
        if (failInsert) return { data: null, error: { message: "insert failed" } };
        rows.push(inserted!);
        return { data: { id: inserted!.id }, error: null };
      }
      if (mode === "count") return failCount ? { count: null, error: { message: "count failed" } } : { count: found.length, error: null };
      if (failSelect && table === "course_gists") return { data: null, error: { message: "select failed" } };
      return { data: found, error: null };
    };
    // A real promise with the query methods on it: the chain is built synchronously, so run() sees all of it.
    const builder = Object.assign(Promise.resolve().then(run), {
      select(_columns?: string, options?: { count?: string; head?: boolean }) {
        if (options?.head) mode = "count";
        return builder;
      },
      insert(row: Row) {
        mode = "insert";
        inserted = { id: `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`, created_at: new Date().toISOString(), ...row };
        return builder;
      },
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), builder),
      gte: (column: string, value: unknown) => (filters.push((row) => String(row[column]) >= String(value)), builder),
      gt: (column: string, value: unknown) => (filters.push((row) => String(row[column]) > String(value)), builder),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), builder),
      order: () => builder,
      single: () => builder
    });
    return builder;
  };
  return { rows, from: query };
}
