# operate/supabase/contracts

Contract steps that are written but must not run yet: each removes or narrows something that a
deployed release still uses. Nothing here is a migration. `supabase db push`, the release harness
and `pnpm check:migrations` read only `operate/supabase/migrations`, so a file here cannot be applied with
the others by accident, and each one also refuses to run unless `tutors.contract_ok` is set.

A file moves into `operate/supabase/migrations` in the release **after** the one whose code stopped using
what it removes, with a `-- contract-for: vX.Y.Z` header naming that release. `pnpm check:migrations`
fails a contract step whose version CHANGELOG.md does not record as released, so the move cannot
land in the same release as its expand. See [docs/guides/MIGRATIONS.md](../../../docs/guides/MIGRATIONS.md).

No contract step is waiting here now.

| File | Contracts for | Promote when |
| --- | --- | --- |

Promoted:

| Was | Now | Contracts for |
| --- | --- | --- |
| `revoke_anon_student_data.sql` | `operate/supabase/migrations/20261216000000_revoke_anon_student_data.sql` | v18.0.0 (PR #320, server-side student data); rehearsal and rollout in [docs/guides/SERVER-WRITES.md](../../../docs/guides/SERVER-WRITES.md#rehearsal-and-rollout) |
