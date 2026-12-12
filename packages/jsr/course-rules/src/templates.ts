/**
 * The netlify.toml that `tutors create` writes, and that V011's fix writes into a course that has none.
 * A unit test holds this byte-identical to the create package's template.
 */
export const netlifyToml = `# Build & publish this Tutors course straight from Git.
# Connect the repository in Netlify; no other settings needed.
# The build checks the course first: a course with errors fails to deploy,
# and the deploy log says what to fix.

[build]
  command = "npx --yes tutors@5 validate && npx --yes tutors@5 build"
  publish = "json"

# The tutors program needs Node 22 or later.
[build.environment]
  NODE_VERSION = "22"

# The site is read by the tutors.dev reader, which fetches tutors.json
# cross-origin - allow that, and bounce direct visits to the reader.
[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/*"
  [headers.values]
    Access-Control-Allow-Origin = "*"
`;
