# JSR forwarding packages

Tutors moved from JSR and Deno to npm and Node (issue #640). The `tutors` npm package
(`src/apps/cli/npm/tutors`) is now the one program: `npx tutors build`, `website`, `validate`,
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

**Nothing here is published yet.** The job waits on the repository variable `PUBLISH_JSR_FORWARDERS`, which is
unset until `npx tutors` has settled (issue #640). A version on JSR can be yanked but never withdrawn, and
courses that name no version would pick a forwarder up the moment it appeared, so these wait. Until the variable
is set to `true`, JSR serves the versions it already has: a course pinned to `jsr:@tutors/tutors@5.3.0` and one
with no version both keep building with the Deno code they run today, and only a course moved to
`npx --yes tutors@5` gets what is new. Before setting it, check each `deno.json` version against what npm
serves, since those are set by hand.

Libraries Tutors once published to JSR (`@tutors/tutors-model-lib`, `@tutors/tutors-gen-lib`,
`@tutors/course-rules` and others) get no new versions; the versions already on JSR stay there.
