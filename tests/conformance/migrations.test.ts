import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../tools/scripts/checks/lib/repo.ts";
import { claimCovers, contractFor, evaluate, layoutFindings, MIGRATIONS_DIR, readClaims, releasedVersions, scanMigration, splitStatements, sqlBefore } from "../../tools/scripts/checks/migrations.ts";

// The two fixtures mirror tests/fixtures/migrations/{b-bad,b-good} in the release harness.
const BAD = `
-- Contract while a still runs: drops a column a reads, narrows another, adds NOT NULL with no default.
ALTER TABLE app_errors DROP COLUMN user_agent;
ALTER TABLE app_errors ALTER COLUMN context TYPE JSON;
ALTER TABLE app_errors ADD COLUMN tenant TEXT NOT NULL;
DROP INDEX idx_app_errors_level;
`;
const GOOD = `
-- Expand only: a nullable column, an index and a policy. Version a keeps working.
ALTER TABLE app_errors ADD COLUMN IF NOT EXISTS release TEXT;
CREATE INDEX IF NOT EXISTS idx_app_errors_release ON app_errors (release);
CREATE POLICY "anon_update_app_errors" ON app_errors FOR UPDATE TO anon USING (true);
`;

const scopes = (sql: string) => scanMigration("m.sql", sql).map((f) => `${f.kind} ${f.scope}`);

describe("migration check: the committed directory", () => {
  const files = readdirSync(join(REPO_ROOT, MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql"));

  it("names every migration <version>_<snake_case>.sql with a unique version", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(layoutFindings(files)).toEqual([]);
  });

  const shipped = readFileSync(join(REPO_ROOT, "tests/conformance/shipped-contract-migrations.txt"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("|")[0].trim());

  it("finds nothing destructive in what is committed, except the contract steps that shipped with a claim", () => {
    const found: string[] = [];
    for (const file of files) {
      const sql = readFileSync(join(REPO_ROOT, MIGRATIONS_DIR, file), "utf8");
      const findings = scanMigration(file, sql, sqlBefore(file, files));
      const errors = findings.filter((f) => f.severity === "error");
      // A contract step written as one DO block is recorded by its `do-block` scope: the scan cannot see inside it.
      found.push(...findings.filter((f) => f.severity !== "warn").map((f) => `${file} ${f.scope}`));
      expect(errors.filter((f) => !shipped.includes(`${file} ${f.scope}`))).toEqual([]);
    }
    expect(shipped.filter((entry) => !found.includes(entry))).toEqual([]);
  });
});

describe("migration check: destructive statements", () => {
  it("flags what the harness's b-bad fixture does", () => {
    expect(scopes(BAD)).toEqual(["drop-column app_errors.user_agent", "change-type app_errors.context", "add-not-null-column app_errors.tenant", "drop-index idx_app_errors_level"]);
  });

  it("passes what the harness's b-good fixture does", () => {
    expect(scopes(GOOD)).toEqual([]);
  });

  it("reads drops, renames and NOT NULL in their common spellings", () => {
    expect(scopes('DROP TABLE IF EXISTS public.old_a, "Old_B" CASCADE;')).toEqual(["drop-table old_a", "drop-table Old_B"]);
    expect(scopes("ALTER TABLE t RENAME COLUMN a TO b;")).toEqual(["rename-column t.a"]);
    expect(scopes("ALTER TABLE t RENAME TO u;")).toEqual(["rename-table t"]);
    expect(scopes("ALTER TABLE t ALTER COLUMN c SET DATA TYPE bigint;")).toEqual(["change-type t.c"]);
    expect(scopes("ALTER TABLE t ALTER c SET NOT NULL;")).toEqual(["set-not-null t.c"]);
    expect(scopes("ALTER TABLE ONLY t ADD c int NOT NULL, DROP COLUMN IF EXISTS d;")).toEqual(["add-not-null-column t.c", "drop-column t.d"]);
    expect(scopes('DROP POLICY IF EXISTS "p one" ON public.t;')).toEqual(["drop-policy t:p one"]);
    expect(scopes("DROP FUNCTION get_error_counts(int);")).toEqual(["drop-function get_error_counts/1"]);
    expect(scopes("DROP FUNCTION f();")).toEqual(["drop-function f/0"]);
    expect(scopes("TRUNCATE TABLE t;")).toEqual(["truncate t"]);
  });

  it("allows additive changes", () => {
    expect(scopes("ALTER TABLE t ADD COLUMN c int NOT NULL DEFAULT 0;")).toEqual([]);
    expect(scopes("ALTER TABLE t ADD COLUMN c int;")).toEqual([]);
    expect(scopes("ALTER TABLE t ADD CONSTRAINT k CHECK (a > 0);")).toEqual([]);
    expect(scopes("ALTER TABLE t DROP CONSTRAINT k;")).toEqual([]);
    expect(scopes("ALTER TABLE t ALTER COLUMN c DROP NOT NULL;")).toEqual([]);
    expect(scopes("ALTER TABLE t ALTER COLUMN c SET DEFAULT 1;")).toEqual([]);
    expect(scopes("ALTER TABLE t ADD COLUMN c int GENERATED ALWAYS AS IDENTITY NOT NULL;")).toEqual([]);
  });

  it("ignores comments, strings and function bodies", () => {
    const sql = [
      "-- DROP TABLE nope;",
      "/* ALTER TABLE t DROP COLUMN c; */",
      "INSERT INTO t VALUES ('DROP TABLE x; DROP TABLE y');",
      "CREATE FUNCTION f() RETURNS void AS $body$ BEGIN DROP TABLE inside_body; END; $body$ LANGUAGE plpgsql;"
    ].join("\n");
    expect(scopes(sql)).toEqual([]);
    expect(splitStatements(sql)).toHaveLength(2);
  });

  it("reports the line of the statement", () => {
    const [finding] = scanMigration("m.sql", "-- header\n\nALTER TABLE t\n  DROP COLUMN c;\n");
    expect(finding.line).toBe(3);
  });

  it("warns, without failing, on drops the harness does not compare", () => {
    const [finding] = scanMigration("m.sql", "DROP VIEW v;");
    expect(finding.severity).toBe("warn");
    expect(evaluate([{ file: "m.sql", sql: "DROP VIEW v;" }], []).errors).toEqual([]);
  });
});

describe("migration check: claims", () => {
  const claim = (artefact: string, scope: string) => ({ artefact, scope });
  const [column] = scanMigration("m.sql", "ALTER TABLE app_errors DROP COLUMN user_agent;");

  // A contract step for a release that is out, so only the claims rule is in play here.
  const released = new Set(["16.2.2"]);
  const header = "-- contract-for: v16.2.2\n";

  it("fails an unclaimed destructive statement and says how to claim it", () => {
    const { errors } = evaluate([{ file: "m.sql", sql: header + BAD }], [], released);
    expect(errors).toHaveLength(4);
    expect(errors[0]).toContain('artefact: migration, scope: "app_errors.user_agent"');
  });

  it("accepts a statement a migration claim covers, by name, glob or wildcard artefact", () => {
    expect(claimCovers(claim("migration", "app_errors.user_agent"), column)).toBe(true);
    expect(claimCovers(claim("migration", "app_errors.*"), column)).toBe(true);
    expect(claimCovers(claim("*", "**"), column)).toBe(true);
    expect(claimCovers(claim("dom", "app_errors.user_agent"), column)).toBe(false);
    expect(claimCovers(claim("migration", "other.user_agent"), column)).toBe(false);
    const report = evaluate([{ file: "m.sql", sql: header + "ALTER TABLE app_errors DROP COLUMN user_agent;" }], [claim("migration", "app_errors.user_agent")], released);
    expect(report.errors).toEqual([]);
    expect(report.claimed).toHaveLength(1);
  });

  it("reads claims from a claims file and tolerates a broken one", () => {
    expect(readClaims("claims: []\n")).toEqual([]);
    expect(readClaims('claims:\n  - artefact: migration\n    scope: "t.c"\n    reason: "CHANGELOG 16.4.0: drop c"\n')).toEqual([
      { artefact: "migration", scope: "t.c", reason: "CHANGELOG 16.4.0: drop c" }
    ]);
    expect(readClaims("claims: [")).toEqual([]);
  });
});

describe("migration check: a contract step never lands in the release of its expand", () => {
  const claims = [{ artefact: "migration", scope: "*" }];
  const released = releasedVersions("## Reader\n\n### Unreleased\n\n### v16.2.2 (2026-09)\n\n## Time\n\n### v16.2.0 (2026-09)\n");
  const drop = "DROP POLICY p ON t;";

  it("reads the released versions from CHANGELOG.md headings, not the Unreleased section", () => {
    expect([...released].sort()).toEqual(["16.2.0", "16.2.2"]);
  });

  it("reads the release a migration contracts for from its header line", () => {
    expect(contractFor("-- contract-for: v16.2.2\nDROP POLICY p ON t;")).toBe("16.2.2");
    expect(contractFor("-- contract-for: (set when promoting)\n")).toBeNull();
    expect(contractFor(drop)).toBeNull();
  });

  it("fails a claimed contract step that names no release", () => {
    const { errors } = evaluate([{ file: "m.sql", sql: drop }], claims, released);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("contract-for");
  });

  it("fails a contract step for a release that is not out yet: the same release as its expand", () => {
    const { errors } = evaluate([{ file: "m.sql", sql: `-- contract-for: v16.3.0\n${drop}` }], claims, released);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("cannot land in the same release as its expand");
  });

  it("accepts a claimed contract step for a released version", () => {
    expect(evaluate([{ file: "m.sql", sql: `-- contract-for: v16.2.2\n${drop}` }], claims, released).errors).toEqual([]);
  });

  it("counts a DO block that drops or revokes, and a REVOKE from anon, as contract steps", () => {
    const doBlock = "DO $$ BEGIN EXECUTE 'x'; DROP POLICY IF EXISTS p ON t; END $$;";
    expect(scanMigration("m.sql", doBlock).map((f) => f.kind)).toEqual(["opaque-contract"]);
    expect(scanMigration("m.sql", "REVOKE ALL ON TABLE t FROM anon, PUBLIC;").map((f) => f.kind)).toEqual(["revoke"]);
    expect(evaluate([{ file: "m.sql", sql: doBlock }], [], released).errors[0]).toContain("contract-for");
    expect(evaluate([{ file: "m.sql", sql: "REVOKE SELECT ON t FROM authenticated;" }], [], released).errors[0]).toContain("contract-for");
  });

  it("leaves expand-only migrations alone, including a DO block that only creates and a REVOKE from PUBLIC followed by grants", () => {
    const expand = [
      "DO $$ BEGIN EXECUTE 'CREATE POLICY p ON t FOR SELECT TO anon USING (true)'; END $$;",
      "REVOKE ALL ON FUNCTION f(INT) FROM PUBLIC; GRANT EXECUTE ON FUNCTION f(INT) TO anon;",
      "CREATE TABLE IF NOT EXISTS t (id int);"
    ];
    for (const sql of expand) expect(evaluate([{ file: "m.sql", sql }], [], released).errors, sql).toEqual([]);
  });

  it("keeps a written contract step out of operate/supabase/migrations, refusing to run without tutors.contract_ok", () => {
    const dir = join(REPO_ROOT, "operate/supabase/contracts");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      const sql = readFileSync(join(dir, file), "utf8");
      expect(sql, file).toMatch(/current_setting\('tutors\.contract_ok', true\)/);
      // One statement, so the guard's exception stops all of it even in a client that continues on error.
      expect(splitStatements(sql).map((s) => s.text.slice(0, 5).toUpperCase()), file).toEqual(["DO $$"]);
      // Promoted means moved, not copied: the same step must not also be a migration.
      expect(readdirSync(join(REPO_ROOT, MIGRATIONS_DIR)).some((m) => m.endsWith(`_${file}`)), file).toBe(false);
    }
  });
});

describe("migration check: a migration may narrow what it creates", () => {
  const released = new Set(["16.2.2"]);
  const fixtures = join(REPO_ROOT, "tests/conformance/fixtures/migrations");
  const errorsOf = (sql: string, elsewhere: string[] = []) => evaluate([{ file: "m.sql", sql }], [], released, () => elsewhere).errors;
  const kinds = (sql: string, elsewhere: string[] = []) => scanMigration("m.sql", sql, elsewhere).map((f) => f.kind);

  // PRs #495, #497 and #499, without the contract-for headers they had to carry to pass.
  for (const file of ["pr495_assistance_requests.sql", "pr497_feedback_annotations.sql", "pr499_insights_views.sql"]) {
    const sql = readFileSync(join(fixtures, file), "utf8");

    it(`passes ${file}, whose revokes narrow only what it creates`, () => {
      expect(contractFor(sql)).toBeNull();
      expect(scanMigration(file, sql, sqlBefore("99999999_last.sql"))).toEqual([]);
      expect(evaluate([{ file, sql }], [], released, sqlBefore).errors).toEqual([]);
    });

    it(`fails ${file} when what it revokes is a different object`, () => {
      const mutated = sql.replace(/(REVOKE (?:EXECUTE|ALL) ON (?:FUNCTION )?public\.)(\w+)/g, "$1other_$2");
      expect(mutated).not.toBe(sql);
      expect(errorsOf(mutated)[0]).toContain("contract-for");
    });
  }

  it("fails a revoke on a table the file does not create", () => {
    expect(errorsOf("REVOKE ALL ON public.app_errors FROM anon;")[0]).toContain("contract-for");
    expect(errorsOf("DO $$ BEGIN EXECUTE format('REVOKE ALL ON public.app_errors FROM %I', 'anon'); END $$;")[0]).toContain("contract-for");
  });

  it("fails a table created in one file and revoked in another", () => {
    const [create, revoke] = ["CREATE TABLE public.t (id int);", "REVOKE ALL ON public.t FROM anon;"];
    expect(evaluate([{ file: "a.sql", sql: create }, { file: "b.sql", sql: revoke }], [], released).errors).toHaveLength(1);
    expect(evaluate([{ file: "a.sql", sql: create }, { file: "b.sql", sql: revoke }], [], released).errors[0]).toMatch(/^b\.sql/);
  });

  it("fails a revoke on a different table, schema or function signature than the one created", () => {
    expect(kinds("CREATE TABLE t (id int); REVOKE ALL ON u FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE TABLE t (id int); REVOKE ALL ON t, u FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE TABLE private.t (id int); REVOKE ALL ON public.t FROM anon;")).toEqual(["revoke"]);
    expect(kinds('CREATE TABLE "T" (id int); REVOKE ALL ON t FROM anon;')).toEqual(["revoke"]);
    expect(kinds("CREATE FUNCTION f(a text) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION f(int) FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE FUNCTION f(a text) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION f(text, text) FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE FUNCTION f(a text) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION g(text) FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE TYPE t AS (a int); REVOKE ALL ON t FROM anon;")).toEqual(["revoke"]);
  });

  it("fails a revoke that comes before the create", () => {
    expect(kinds("REVOKE ALL ON t FROM anon; CREATE TABLE t (id int);")).toEqual(["revoke"]);
    expect(kinds("DO $$ BEGIN EXECUTE 'REVOKE ALL ON t FROM anon'; END $$; CREATE TABLE t (id int);")).toEqual(["opaque-contract"]);
  });

  it("fails what it cannot place: a schema-wide revoke, a name built at run time, a DO block that also narrows something else", () => {
    expect(kinds("CREATE TABLE t (id int); REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;")).toEqual(["revoke"]);
    expect(kinds("CREATE TABLE t (id int); DO $$ BEGIN EXECUTE format('REVOKE ALL ON %I FROM anon', 't'); END $$;")).toEqual(["opaque-contract"]);
    expect(kinds("CREATE TABLE t (id int); DO $$ BEGIN EXECUTE 'REVOKE ALL ON t FROM anon'; DROP POLICY p ON u; END $$;")).toEqual(["opaque-contract"]);
  });

  it("fails IF NOT EXISTS or OR REPLACE of an object that may already exist: an earlier migration or script names it", () => {
    const earlier = ["CREATE TABLE IF NOT EXISTS \"tutors-connect-users\" (id text);", "CREATE FUNCTION public.f(p text) RETURNS int AS $$ $$ LANGUAGE sql;"];
    expect(kinds('CREATE TABLE IF NOT EXISTS "tutors-connect-users" (id text); REVOKE ALL ON "tutors-connect-users" FROM anon;', earlier)).toEqual(["revoke"]);
    expect(kinds("CREATE OR REPLACE FUNCTION public.f(p text) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION public.f(text) FROM anon;", earlier)).toEqual(["revoke"]);
    // A plain CREATE fails if the object exists, so it proves the object is new whatever else names it.
    expect(kinds('CREATE TABLE "tutors-connect-users" (id text); REVOKE ALL ON "tutors-connect-users" FROM anon;', earlier)).toEqual([]);
    // The legacy tables production had before this directory count as created elsewhere.
    expect(kinds("CREATE TABLE IF NOT EXISTS public.calendar (id text); REVOKE ALL ON public.calendar FROM anon;", sqlBefore("99999999_last.sql"))).toEqual(["revoke"]);
  });

  it("fails an unqualified name once the file changes search_path", () => {
    expect(kinds("SET search_path = private; CREATE TABLE t (id int); REVOKE ALL ON public.t FROM anon;")).toEqual(["revoke"]);
    expect(kinds("SET search_path = private; CREATE TABLE t (id int); REVOKE ALL ON t FROM anon;")).toEqual([]);
  });

  it("passes narrowing of tables, views, functions, sequences, types and policies the file created, in their common spellings", () => {
    const own = [
      'CREATE TABLE IF NOT EXISTS public."Feedback" (id int); REVOKE ALL ON TABLE "Feedback" FROM anon, authenticated;',
      "CREATE TABLE t (id int); REVOKE SELECT (id), UPDATE ON public.t FROM authenticated;",
      "CREATE OR REPLACE VIEW public.v AS SELECT 1; REVOKE ALL ON public.v FROM anon;",
      "CREATE MATERIALIZED VIEW IF NOT EXISTS mv AS SELECT 1; REVOKE ALL ON mv FROM anon;",
      "CREATE SEQUENCE IF NOT EXISTS s; REVOKE USAGE ON SEQUENCE public.s FROM anon;",
      "CREATE FUNCTION public.f(p_id integer, OUT n int, p_at timestamptz DEFAULT now()) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION f(int, timestamp with time zone) FROM anon;",
      "CREATE FUNCTION f(double precision) RETURNS int AS $$ $$ LANGUAGE sql; REVOKE EXECUTE ON FUNCTION f(float8) FROM anon;",
      "CREATE FUNCTION f() RETURNS int AS $$ $$ LANGUAGE sql; REVOKE ALL ON FUNCTION f FROM anon;",
      "CREATE TYPE public.mood AS ENUM ('a'); REVOKE USAGE ON TYPE mood FROM anon;",
      "CREATE TABLE t (id int); CREATE POLICY p ON t FOR SELECT TO anon USING (true); DROP POLICY p ON public.t;",
      "CREATE TABLE t (id int, c text); ALTER TABLE t DROP COLUMN c; ALTER TABLE t ALTER COLUMN id SET NOT NULL;",
      "CREATE TABLE t (id int); CREATE INDEX t_id ON public.t (id); DROP INDEX public.t_id;",
      "CREATE TABLE t (id int); DO $$ BEGIN IF true THEN EXECUTE format('REVOKE ALL ON public.t FROM %I', 'anon'); END IF; DROP POLICY IF EXISTS p ON t; END $$;"
    ];
    for (const sql of own) expect(kinds(sql), sql).toEqual([]);
  });
});

describe("migration check: layout rules", () => {
  it("rejects bad names and duplicate versions", () => {
    expect(layoutFindings(["20260901_ok.sql"])).toEqual([]);
    expect(layoutFindings(["Add Users.sql"])[0]).toMatch(/name must be/);
    expect(layoutFindings(["1_x.sql"])[0]).toMatch(/name must be/);
    expect(layoutFindings(["20260901_a.sql", "20260901_b.sql"])[0]).toMatch(/shares its version prefix/);
  });

  it("rejects editing or deleting a merged migration, and a new one that sorts before the newest", () => {
    const existing = ["20260822_create_app_errors.sql", "20260901_expand.sql"];
    const all = [...existing, "20260830_late.sql"];
    expect(layoutFindings(all, existing, [{ status: "M", file: existing[0] }])[0]).toMatch(/never edited/);
    expect(layoutFindings(existing, existing, [{ status: "D", file: existing[0] }])[0]).toMatch(/never deleted/);
    expect(layoutFindings(all, existing, [{ status: "A", file: "20260830_late.sql" }])[0]).toMatch(/must sort after every existing one/);
    expect(layoutFindings([...existing, "20260902_next.sql"], existing, [{ status: "A", file: "20260902_next.sql" }])).toEqual([]);
  });
});
