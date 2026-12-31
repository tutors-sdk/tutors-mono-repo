# Grafana on the production database

How to point a Grafana at the production (or staging) Supabase database and show the Tutors learning dashboard.
[README.md](README.md) covers what the pieces are and running them on your own machine.

You need the Supabase project's dashboard, a way to run SQL on that database (`psql`, or Studio's SQL editor), and
a Grafana, installed natively or run from this folder's `docker-compose.yml`.

## 1. Create the views and the read-only role

Run both files on the production database, in this order. In Studio, paste each file into the SQL editor. With `psql`,
from the repository root:

```bash
psql "$PROD_ADMIN_CONN" -f operate/observability/grafana/sql/reporting_views.sql
psql "$PROD_ADMIN_CONN" -f operate/observability/grafana/sql/grafana_reader.sql
```

The first creates the `tutors_reporting` schema and its five views. The second creates `grafana_reader`, which can read
those views and nothing else. Its password in the file is a placeholder, so change it straight away:

```sql
ALTER ROLE grafana_reader PASSWORD '<a strong password used nowhere else>';
```

## 2. Find the connection details

Open **Connect** in the Supabase dashboard and choose **Session pooler**.

| Setting  | Value                                                                       |
| -------- | --------------------------------------------------------------------------- |
| Host     | the pooler host shown there, such as `aws-0-<region>.pooler.supabase.com`   |
| Port     | `5432`                                                                      |
| Database | `postgres`                                                                  |
| User     | `grafana_reader.<project-ref>`: the pooler needs the project after the role |
| Password | the one you set in step 1                                                   |
| SSL mode | `require`                                                                   |

Use the session pooler, not the transaction pooler: Grafana keeps its connections open, and transaction mode does not
support prepared statements.

## 3. Add the data source

In Grafana, open **Connections → Data sources → Add data source → PostgreSQL**, fill in the values from step 2 and
choose **Save & test**. Entering them there keeps the password out of files.

If you run Grafana from this folder, you can instead copy `.env.example` to `.env` and put the values in the
`STAGING_DB_*` variables. The data source is then called **Tutors Staging (Supabase)**, whichever database it reads.
Set `GF_ADMIN_PASSWORD` in the same file before the first start.

## 4. Import the dashboard

Open **Dashboards → New → Import**, upload `dashboards/tutors-overview.json`, then pick your data source in the
**Data source** list at the top of the dashboard. The container loads the dashboard by itself, so there you only pick
the data source.

## 5. Check it

| Panel                | View                 | What to expect                                        |
| -------------------- | -------------------- | ----------------------------------------------------- |
| Daily engagement     | `v_daily_engagement` | hours active and page loads for each day              |
| Top learning objects | `v_lo_time`          | learning objects with their students and interactions |
| Most active students | `v_student_activity` | students by name, with their activity                 |
| Course activity      | `v_course_activity`  | one row for each course                               |
| Errors by level      | `v_errors`           | recent errors; empty when none were logged            |

Then check that the role is held to the views:

```sql
SET ROLE grafana_reader;
SELECT * FROM learning_records LIMIT 1;            -- must fail: permission denied
SELECT * FROM tutors_reporting.v_lo_time LIMIT 1;  -- must work
RESET ROLE;
```

## Before you share it

- **The dashboard names students.** `v_student_activity` carries names and GitHub logins, and `v_errors` can carry a
  login. Give access only to people who may see them, and leave anonymous access off.
- Grafana's admin password is not the default.
- `.env` is not committed (it is in `.gitignore`).
- Grafana never connects as `service_role` or `postgres`: a direct connection is not held by Row-Level Security.

## Change or remove it

After a change to `sql/reporting_views.sql`, run the file again. It replaces the views in place, and the role keeps its
access.

To remove everything:

```sql
DROP OWNED BY grafana_reader;  -- its grants, including the default ones DROP ROLE would refuse over
DROP ROLE grafana_reader;
DROP SCHEMA tutors_reporting CASCADE;
```
