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
npx tutors --version
```

Pin the major in a build command so a later major never surprises a course: `npx tutors@5 build`.

A Netlify site built by the generator:

```toml
[build]
  command = "npx --yes tutors@5 validate && npx --yes tutors@5 build"
  publish = "json"
```

Needs Node 22 or later. The program is `packages/jsr/tutors-cli` in
[tutors-sdk/tutors-mono-repo](https://github.com/tutors-sdk/tutors-mono-repo), bundled with the Tutors libraries it
is made of (`packages/npm/tutors/build.mjs`). Each release is published from GitHub Actions with npm provenance.

The `deno run -A jsr:@tutors/tutors` (and `tutors-lite`, `tutors-create`) commands in existing courses keep working:
those JSR names now forward to this package (`packages/jsr-forward`). Each release also carries the program as a
single executable for Windows, macOS and Linux, for computers without Node.
