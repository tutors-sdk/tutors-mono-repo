# @tutors/lab-check

`tutors lab-check` follows a course's labs the way a student would, and says which steps no longer work.

It reads the notes, runs each command, writes each file, starts the app and tries its pages and forms. When a step
fails, it tries fixes in a copy of the project and reports the first that gets past the failure, with the line of the
notes to change. It uses no AI model and needs no account.

```bash
npx tutors lab-check                      # every lab in the course in this folder
npx tutors lab-check courses/web --only book-2   # only the labs whose folder name contains "book-2"
npx tutors lab-check --read               # what it takes each step to ask for; runs nothing
```

The report goes in `lab-check-report/` (`--out` changes that) as `report.html`, `report.md` and `report.json`. The
command exits with 0 when it finds no problem, 1 when a step or a lab's finished project fails, and 3 when it could
not run.

**It runs the commands in the notes.** Use it on notes you trust, or on a throwaway machine such as GitHub Actions.
The commands get an empty home folder and none of your environment variables but the ones that name a proxy, its
certificate or an npm registry. That is not a sandbox: they can still read and write your files.

## Every week

A package can break a lab with nobody touching the notes. This workflow, saved in a course repository as
`.github/workflows/lab-check.yml`, checks every Monday and whenever the notes change:

```yaml
name: Lab check
on:
  schedule:
    - cron: "17 6 * * 1"
  push:
    paths: ["**.md", "**.zip"]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  lab-check:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npx --yes tutors lab-check
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: lab-check-report
          path: lab-check-report
```

A run that finds a problem fails, and shows the report on its summary page. GitHub switches off a schedule in a
public repository after 60 days with no activity; the Actions tab turns it back on.

## How sure it is

| The report says              | What happened                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| Tried, and it works          | The step failed as written, and passed with the fix                                    |
| Tried, and it gets past this | The fix cured this failure, and another one follows                                    |
| None found                   | The step failed and no fix helped. It could be the notes, or the check misreading them |
| Only checked in part         | The check stopped, or could not place enough of the code. The report says why          |

## What it can't check

- Labs that need MongoDB (unless it is running on port 27017), another service, an account or a set-up wizard.
- Labs in languages other than JavaScript, and changes to part of a Svelte or TypeScript file.
- Steps written only for Windows, anything shown only in a picture, and exercises.

## How it works

| File                                    | What it does                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| `read.ts`                               | Splits the notes into headings, paragraphs and code, with line numbers                 |
| `plan.ts`                               | Decides what each piece asks for: a command, an edit, a try, or something to skip      |
| `project.ts`, `place.ts`                | Work out which file a piece of code belongs in                                         |
| `syntax.ts`, `merge.ts`                 | Put a fragment of code where a student would                                           |
| `machine.ts`                            | Runs commands and apps. The `Machine` interface is the port the tests replace          |
| `page.ts`, `walk.ts`                    | Go through a running app's links and forms                                             |
| `explain.ts`, `finished.ts`             | Suggest causes and fixes, from versions noted in the lab and from its finished project |
| `check.ts`                              | Follows a lab step by step and tries the fixes                                         |
| `report.ts`, `report-html.ts`, `cli.ts` | Write the reports and run the command                                                  |

Rules 1000-1005 in `tests/bdd/features/instructor/lab-check.feature` say what it promises. The unit tests are in
`tests/unit/lab-check`.
