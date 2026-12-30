import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, expect, vi } from "vitest";
import { applyMigrations, legacyDatabase, repoMigrations, type Migration } from "../../../../tools/scripts/checks/data-schema.ts";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/developer/anon-data-access.feature");
// PGlite starts a whole Postgres in process: allow a step the time a cold start takes on CI.
vi.setConfig({ testTimeout: 120_000 });

const REVOCATION = "20261216000000_revoke_anon_student_data.sql";
const FIXTURES = "tests/data/anon-access";
const CONTENT_LOCKS = "src/platform/rbac/sql/002_content_locks.sql";
const PUBLIC_TABLES = ["tutors-connect-courses", "tutors-connect-latest", "tutors_content_locks"];
const UNTRUSTED = ["anon", "authenticated"];

const fixture = (name: string) => readText(`${FIXTURES}/${name}`);
const migrations = repoMigrations();
const revocation = migrations.find((m) => m.file.endsWith(REVOCATION)) as Migration;
const before = migrations.filter((m) => m !== revocation);

interface Probe {
  role_name: string;
  target: string;
  operation: string;
  outcome: string;
}

/** A database as the Supabase baseline, the legacy tables and their rows, and Supabase's default grants leave it. */
async function supabaseDatabase(): Promise<PGlite> {
  const db = await legacyDatabase(undefined, { seeded: true });
  await db.exec(fixture("supabase-defaults.sql"));
  return db;
}

let upgradedOnce: Promise<PGlite> | undefined;

/**
 * An upgraded database: the old access, then every migration before the revocation, then the probes. It is built
 * once per file. Starting a copy of a database costs far more than the scenario that uses it, so most scenarios
 * run in a transaction on this one and roll it back; the ones where the revocation must fail get a copy of their own.
 */
function upgradedDatabase(): Promise<PGlite> {
  upgradedOnce ??= (async () => {
    const db = await supabaseDatabase();
    await db.exec(fixture("legacy-access.sql"));
    await applyMigrations(db, before);
    await db.exec(fixture("probe.sql"));
    return db;
  })();
  return upgradedOnce;
}
afterAll(async () => (await upgradedOnce)?.close());

/** A database built today: the content-lock script before or after every migration, the revocation included. */
async function freshDatabase(order: string): Promise<PGlite> {
  const db = await supabaseDatabase();
  if (order === "before") await db.exec(readText(CONTENT_LOCKS));
  await applyMigrations(db, migrations);
  if (order === "after") await db.exec(readText(CONTENT_LOCKS));
  await db.exec(fixture("probe.sql"));
  return db;
}

const probes = async (db: PGlite) => (await db.query<Probe>("SELECT * FROM access_probe.matrix()")).rows;
const permissions = async (db: PGlite) => (await db.query<{ p: string }>("SELECT p FROM access_probe.permissions() AS p")).rows.map((r) => r.p);
const outcome = (rows: Probe[], role: string, target: string, operation: string) =>
  rows.find((r) => r.role_name === role && r.target === target && r.operation === operation)?.outcome;
const isFunction = (target: string) => target.startsWith("public.");

/** What the revocation removes and is still there: probes that get further than they should, policies and function grants. */
async function leftovers(db: PGlite): Promise<string[]> {
  const found: string[] = [];
  for (const p of await probes(db)) {
    if (!UNTRUSTED.includes(p.role_name)) continue;
    // A read of a public table is whatever its policies make it (anon reads it; authenticated has no read policy).
    if (!isFunction(p.target) && p.operation === "select" && PUBLIC_TABLES.includes(p.target)) continue;
    if (p.outcome !== "refused") found.push(`${p.role_name} ${p.operation} ${p.target}: ${p.outcome}`);
  }
  const policies = await db.query<{ p: string }>(
    `SELECT format('policy %s on %s (%s)', policyname, tablename, cmd) AS p FROM pg_policies
     WHERE schemaname = 'public' AND tablename IN (SELECT table_name FROM access_probe.tables())
       AND permissive = 'PERMISSIVE' AND roles && ARRAY['anon', 'authenticated', 'public']::name[]
       AND (cmd <> 'SELECT' OR tablename <> ALL ($1::text[]))`,
    [PUBLIC_TABLES]
  );
  found.push(...policies.rows.map((r) => r.p));
  const functions = await db.query<{ p: string }>(
    `SELECT format('%s may execute %s', r, f.signature) AS p FROM access_probe.functions() f CROSS JOIN unnest($1::text[]) r
     WHERE to_regprocedure(f.signature) IS NOT NULL AND has_function_privilege(r, to_regprocedure(f.signature), 'EXECUTE')`,
    [UNTRUSTED]
  );
  found.push(...functions.rows.map((r) => r.p));
  return found;
}

describeFeature(feature, ({ Rule }) => {
  let db: PGlite;
  let failure: Error | undefined;
  let snapshot: string[];

  /** The shared upgraded database, in a transaction that `release` rolls back. */
  const upgraded = async () => {
    db = await upgradedDatabase();
    // A scenario that failed part-way may have left its transaction open.
    await db.exec("ROLLBACK");
    await db.exec("BEGIN");
    failure = undefined;
  };
  /**
   * A copy of the upgraded database, for a revocation that must fail: it runs outside any transaction, as it does
   * in production, so what it leaves behind is its own doing and not a rollback's.
   */
  const upgradedCopy = async () => {
    db = (await (await upgradedDatabase()).clone()) as PGlite;
    failure = undefined;
  };
  const release = async (d: PGlite = db) => {
    if (d === (await upgradedOnce)) await d.exec("ROLLBACK");
    else await d.close();
  };
  const revoke = async (migration: Migration = revocation) => {
    snapshot = await permissions(db);
    failure = await applyMigrations(db, [migration]).then(
      () => undefined,
      (e: Error) => e
    );
  };
  const unchanged = async () => {
    expect(await permissions(db)).toEqual(snapshot);
    await release();
  };

  Rule(
    "When the migrations are applied to a database holding the old anon access, tutors shall refuse anon and authenticated every read of a personal table, every write to the tables the revocation covers and every call of the student-counter functions.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenario("The old access lets anon in before the revocation and not after", ({ Given, When, Then, And }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        Then("anon can read every covered table, insert into and update every one but whiteboard_scenes, and call every student-counter function", async () => {
          const rows = (await probes(db)).filter((r) => r.role_name === "anon");
          const tables = [...new Set(rows.filter((r) => !isFunction(r.target)).map((r) => r.target))];
          expect(tables).toHaveLength(10);
          for (const table of tables) {
            expect(outcome(rows, "anon", table, "select"), table).toBe("allowed");
            if (table === "whiteboard_scenes") continue;
            expect(outcome(rows, "anon", table, "insert"), table).toBe("allowed");
            expect(outcome(rows, "anon", table, "update"), table).toBe("allowed");
          }
          const functions = rows.filter((r) => isFunction(r.target));
          expect(functions).toHaveLength(5);
          for (const f of functions) expect(f.outcome, f.target).toBe("allowed");
        });
        And("authenticated can write content locks and whiteboard scenes", async () => {
          const rows = await probes(db);
          for (const table of ["tutors_content_locks", "whiteboard_scenes"]) {
            for (const operation of ["insert", "update", "delete"]) expect(outcome(rows, "authenticated", table, operation), `${operation} ${table}`).toBe("allowed");
          }
        });
        When("the revocation migration is applied", () => revoke());
        Then("anon and authenticated can read only the course catalogue, shared presence and content locks", async () => {
          expect(failure).toBeUndefined();
          const rows = (await probes(db)).filter((r) => UNTRUSTED.includes(r.role_name) && r.operation === "select");
          const reads = rows.filter((r) => r.outcome !== "refused").map((r) => r.target);
          expect([...new Set(reads)].sort(byCodeUnit)).toEqual([...PUBLIC_TABLES].sort(byCodeUnit));
          for (const table of PUBLIC_TABLES) expect(outcome(rows, "anon", table, "select"), table).toBe("allowed");
        });
        And("anon and authenticated can write nothing and call no student-counter function", async () => {
          const rows = (await probes(db)).filter((r) => UNTRUSTED.includes(r.role_name) && r.operation !== "select");
          expect(rows.length).toBe(2 * (10 * 3 + 5));
          expect(rows.filter((r) => r.outcome !== "refused")).toEqual([]);
        });
        And("no policy on a covered table lets anon, authenticated or PUBLIC write or read personal rows", async () => {
          expect(await leftovers(db)).toEqual([]);
          await release();
        });
      });

      RuleScenarioOutline("Each revoke is needed", ({ Given, When, Then }, variables) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        When("the revocation migration is applied without {string} and without its own checks", async () => {
          expect(revocation.sql).toContain(variables.statement);
          const sql = revocation.sql.replaceAll(variables.statement, "NULL;").replaceAll("RAISE EXCEPTION", "RAISE NOTICE");
          await revoke({ file: revocation.file, sql });
        });
        Then("the database is left with access the revocation removes", async () => {
          expect(failure).toBeUndefined();
          expect((await leftovers(db)).length).toBeGreaterThan(0);
          await release();
        });
      });
    }
  );

  Rule(
    "Tutors shall keep the anon reads of the course catalogue, shared presence and content locks, and every privilege of service_role on the tables and functions the revocation covers.",
    ({ RuleScenario }) => {
      RuleScenario("Public reads and the server's key survive the revocation", ({ Given, When, Then, And }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        When("the revocation migration is applied", () => revoke());
        Then("anon can read {string}, {string} and {string}", async (_ctx: unknown, ...tables: string[]) => {
          expect(failure).toBeUndefined();
          const rows = await probes(db);
          for (const table of tables) expect(outcome(rows, "anon", table, "select"), table).toBe("allowed");
        });
        And("service_role can read and write every covered table and call every student-counter function", async () => {
          const rows = (await probes(db)).filter((r) => r.role_name === "service_role");
          expect(rows.length).toBe(10 * 4 + 5);
          expect(rows.filter((r) => r.outcome !== "allowed")).toEqual([]);
          await release();
        });
      });
    }
  );

  Rule(
    "Tutors shall give a fresh database and an upgraded database the same grants and policies for anon, authenticated, service_role and PUBLIC on the tables and functions the revocation covers.",
    ({ RuleScenario, RuleScenarioOutline }) => {
      RuleScenarioOutline("A fresh install ends where an upgrade does", ({ Given, And, When, Then }, variables) => {
        let fresh: PGlite;
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        And("the revocation migration is applied", async () => {
          await revoke();
          expect(failure).toBeUndefined();
        });
        When("a fresh database is built with the content-lock script <order> the migrations", async () => {
          fresh = await freshDatabase(variables.order);
        });
        Then("both databases have the same grants and policies", async () => {
          expect(await permissions(fresh)).toEqual(await permissions(db));
        });
        And("anon and authenticated reach the same tables in both", async () => {
          const reach = async (d: PGlite) =>
            (await probes(d)).filter((r) => UNTRUSTED.includes(r.role_name) && !isFunction(r.target)).map((r) => `${r.role_name} ${r.operation} ${r.target}: ${r.outcome}`);
          expect(await reach(fresh)).toEqual(await reach(db));
          expect(await leftovers(fresh)).toEqual([]);
          await release(fresh);
          await release();
        });
      });

      RuleScenario("The content-lock script leaves an installed table alone", ({ Given, When, Then }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        When("the content-lock script is run on it", async () => {
          snapshot = await permissions(db);
          await db.exec(readText(CONTENT_LOCKS));
        });
        Then("its grants and policies are unchanged", unchanged);
      });
    }
  );

  Rule(
    "When the revocation migration runs a second time or on a database without the tables it covers, tutors shall complete it without an error and leave the grants and policies unchanged.",
    ({ RuleScenario }) => {
      RuleScenario("A second run changes nothing", ({ Given, And, When, Then }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgraded);
        And("the revocation migration is applied", () => revoke());
        When("the revocation migration is applied again", () => revoke());
        Then("it completes and the grants and policies are unchanged", async () => {
          expect(failure).toBeUndefined();
          await unchanged();
        });
      });

      RuleScenario("A database without the covered tables", ({ Given, When, Then }) => {
        Given("a database holding only the Supabase baseline", async () => {
          // The seeded copy, which the file has already started: the rows go with the tables, and starting an unseeded one costs a second boot.
          db = await legacyDatabase(undefined, { seeded: true });
          await db.exec(`DROP TABLE public."tutors-connect-users", public."tutors-connect-courses", public."tutors-connect-latest", public.calendar, public.learning_records`);
        });
        When("the revocation migration is applied", async () => {
          failure = await applyMigrations(db, [revocation]).then(
            () => undefined,
            (e: Error) => e
          );
        });
        Then("it completes without an error", async () => {
          expect(failure).toBeUndefined();
          await release();
        });
      });
    }
  );

  Rule(
    "If the revocation migration cannot remove every privilege it covers while keeping the public reads, then tutors shall fail the whole migration and leave every grant and policy as it was.",
    ({ RuleScenario }) => {
      const fails = async (_ctx: unknown, ...names: string[]) => {
        expect(failure).toBeDefined();
        for (const name of names) expect(failure?.message).toContain(name);
      };

      RuleScenario("A privilege granted by another role", ({ Given, And, When, Then }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgradedCopy);
        And("another role has granted anon insert on {string}", async (_ctx, table: string) => {
          await db.exec(`
            CREATE ROLE probe_grantor NOLOGIN;
            GRANT INSERT ON public.${table} TO probe_grantor WITH GRANT OPTION;
            SET ROLE probe_grantor;
            GRANT INSERT ON public.${table} TO anon;
            RESET ROLE;`);
        });
        When("the revocation migration is applied", () => revoke());
        Then("it fails naming {string} and {string}", fails);
        And("the grants and policies are as they were before it ran", unchanged);
      });

      RuleScenario("A public table readable only through a policy that also allows writes", ({ Given, And, When, Then }) => {
        Given("an upgraded database holding the old anon access and every migration before the revocation", upgradedCopy);
        And("{string} is readable by anon only through a policy for every command", async (_ctx, table: string) => {
          await db.exec(`DROP POLICY anon_select ON public."${table}"; DROP POLICY anon_insert ON public."${table}";
            CREATE POLICY anon_all ON public."${table}" FOR ALL TO anon USING (true) WITH CHECK (true);`);
        });
        When("the revocation migration is applied", () => revoke());
        Then("it fails naming {string}", fails);
        And("the grants and policies are as they were before it ran", unchanged);
      });
    }
  );
});
