# tutors

The Tutors program: everything a lecturer runs on a [Tutors](https://tutors.dev) course folder, from npm, with the
Node you already have.

```bash
npx tutors build        # build the course in this folder into json/, for the Tutors reader
npx tutors website      # build it into html/, a website of its own
npx tutors validate     # check it: tutors validate [folder] [--format text|json|sarif] [--strict] [--fix]
npx tutors import <folder> --name <course name>   # propose a course from a folder of material
npx tutors rewire ...   # reorder, move, retitle, hide, show, remove or restore an item
npx tutors create       # make a new course
npx tutors lab-check    # follow its labs as a student would: tutors lab-check [folder] [--only <lab>] [--read] [--out <folder>]
npx tutors --version
```

`tutors lab-check` runs the commands in the notes, on macOS or Linux, so use it on notes you trust. What it does, how
to run it every week and what it can't check are in its
[README](https://github.com/tutors-sdk/tutors-mono-repo/blob/main/src/course/lab-check/README.md).

A Netlify site built by the generator:

```toml
[build]
  command = "npx --yes tutors validate && npx --yes tutors build"
  publish = "json"
```

Needs Node 22 or later. The program is `src/apps/cli` in
[tutors-sdk/tutors-mono-repo](https://github.com/tutors-sdk/tutors-mono-repo), bundled with the Tutors libraries it
is made of (`src/apps/cli/npm/tutors/build.mjs`). Each release is published from GitHub Actions with npm provenance.

Each release also carries the program as a
single executable for Windows, macOS and Linux, for computers without Node.
