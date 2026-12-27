@developer
Feature: The API site
  As a developer, or an AI agent, new to the Tutors code
  I want a map of every package and what it exports, generated from the code
  So that I can find what exists and how to call it without reading the whole repository

  Issue #785. tools/scripts/docs-site.ts (pnpm docs:site) reads the workspace, the components and the routes;
  TypeDoc, installed apart in tools/docs-site, reads the exported names. The scenarios build the site for a small
  repository written by the steps, with TypeDoc's answer for it given: a library "@tutors/greeting" that exports the
  function "greet", a component library "@tutors/cards" that uses it, and an app "demo" with one endpoint.
  .github/workflows/docs-site.yml runs the real TypeDoc over the real repository on every pull request.

  @rule-0995 @ears-ubiquitous
  Rule: Tutors shall give every name a library package exports a page on the API site with its import, and list it on its package's page with its signature, its comment and a link to that page.

    Scenario: An exported function is on its own page and its package's
      Given the example repository
      When the API site is written
      Then the page of "greet" shows how to import it from "@tutors/greeting"
      And the page of "@tutors/greeting" links "greet" with "Says hello to someone." and "greet(name: string): string"

    Scenario: A name TypeDoc wrote no page for stops the build
      Given the example repository
      And TypeDoc wrote no page for "greet"
      When the API site is written
      Then the build fails naming "@tutors/greeting: greet"

  @rule-0996 @ears-event-driven
  Rule: When a package, a component or a route is added to the workspace, Tutors shall include it in the next build of the API site without a list being edited.

    Scenario: A new package appears with what it uses
      Given the example repository
      When a package "@tutors/farewell" that uses "@tutors/greeting" is added to "src/services/farewell"
      And the API site is written
      Then the home page links "@tutors/farewell"
      And the page of "@tutors/greeting" says it is used by "@tutors/cards" and "@tutors/farewell"

    Scenario: A component is listed with its props, and an endpoint with its methods
      Given the example repository
      When the API site is written
      Then the page of the component "Card" lists the required prop "title" as "What the card is called."
      And it lists the optional prop "size" with its type and its default
      And the page of the app "demo" lists "/api/things/[id]" answering "GET, PUT" with "One thing, read or replaced."

  @rule-0997 @ears-ubiquitous
  Rule: Tutors shall publish with the API site an llms.txt that links every package's page as markdown, and a map.json that holds every exported name with its import, signature, comment and source line.

    Scenario: llms.txt links every package
      Given the example repository
      When the API site is written
      Then llms.txt links "api/greeting/index.md", "api/cards/index.md" and "api/apps/demo/index.md" under "https://example.org/docs/"

    Scenario: map.json holds an exported name
      Given the example repository
      When the API site is written
      Then map.json says "greet" is imported from "@tutors/greeting" and defined at "src/platform/greeting/src/index.ts:2"

  @rule-0998 @ears-event-driven
  Rule: When a commit reaches main, Tutors shall build the API site from it and publish it to GitHub Pages.

    Scenario: Only main is published
      Given the API site's workflow
      Then it runs on a push to "main" and on a pull request
      And the publish job needs the build job to say that Pages is on
      And the build job asks whether Pages is on only for "refs/heads/main" outside a pull request
      And only the publish job may write to Pages

  @rule-0999 @ears-unwanted
  Rule: If GitHub Pages is not switched on, then Tutors shall skip the publication with a notice that names the setting, and pass.

    Scenario: The notice names the setting
      Given GitHub answers that the repository's Pages is "false"
      When the workflow asks whether Pages is on
      Then the step passes and tells the publish job "on=false"
      And the notice says "Settings > Pages > Source"

    Scenario: Nothing is said once Pages is on
      Given GitHub answers that the repository's Pages is "true"
      When the workflow asks whether Pages is on
      Then the step passes and tells the publish job "on=true"
      And there is no notice
