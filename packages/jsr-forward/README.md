# JSR forwarding packages

Tutors moved from JSR and Deno to npm and Node (issue #640). The `tutors` npm package
(`packages/npm/tutors`) is now the one program: `npx tutors build`, `website`, `validate`,
`import`, `rewire` and `create`.

Existing courses still run `deno run -A jsr:@tutors/...` in their `netlify.toml`. Each folder here is
the last JSR version of one of those names. It holds no code of its own: it runs the same command
of the `tutors` npm package (Rule 0807), so an old build command and `npx tutors` give the same
course.

| JSR name                | Runs                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| `@tutors/tutors`        | `tutors build`                                                       |
| `@tutors/tutors-lite`   | `tutors website`                                                     |
| `@tutors/tutors-create` | `tutors validate`, `rewire`, `import`, or `create` for anything else |

`npm-publish.yml` publishes them, after the npm package they forward to, only when JSR does not have
their version yet (Rule 0775). Deno is used there and nowhere else in this repository.

Libraries Tutors once published to JSR (`@tutors/tutors-model-lib`, `@tutors/tutors-gen-lib`,
`@tutors/course-rules` and others) get no new versions; the versions already on JSR stay there.
