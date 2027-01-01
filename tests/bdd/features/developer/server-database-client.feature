@developer
Feature: One server-side database client
  As a maintainer moving Tutors off Supabase
  I want server code to get its database client from one module
  So that changing the client, or the role it uses, is a change to one file

  The module is src/apps/reader/src/lib/server/api/service-client.ts. The check is the
  server-database-client-in-one-factory rule in tools/config/.dependency-cruiser.cjs, run by pnpm test:runway (issue #347).

  @rule-0108 @ears-ubiquitous
  Rule: Tutors shall construct server-side database clients in one factory module.

    Scenario: No other server module builds a client
      Given the repository's product code
      When the architecture check runs
      Then it shall report no "server-database-client-in-one-factory" violation

  @rule-0109 @ears-event-driven
  Rule: When a module outside the server client factory calls the database client constructor, tutors shall fail the architecture check.

    Scenario: A server module that builds its own client is reported
      Given a workspace whose module "src/apps/reader/src/lib/server/own-client.ts" builds its own database client
      When the architecture check runs
      Then it shall report "src/apps/reader/src/lib/server/own-client.ts" as a "server-database-client-in-one-factory" violation
      And it shall not report the factory "src/apps/reader/src/lib/server/api/service-client.ts"
