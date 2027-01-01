Feature: Every app says which scripts a page may run
  As a student reading a course
  I want the browser to run only the scripts Tutors wrote
  So that text or data in a course cannot run code in my session

  The directives are in src/platform/app-config/src/csp.js. SvelteKit writes the header for the pages it renders and adds
  a hash for its own inline script; each app's server hook gives every other answer a header of its own.

  @rule-1023 @ears-event-driven
  Rule: When an app answers a request, tutors shall send a Content-Security-Policy that runs no inline script it did not write.

    Scenario Outline: An answer that is not a page
      When <app> answers a request that renders no page
      Then the answer shall carry a Content-Security-Policy that allows no inline script

      Examples:
        | app       |
        | reader    |
        | catalogue |
        | live      |
        | time      |
        | validator |

    Scenario: A page keeps the policy SvelteKit wrote for it
      When live answers with a page whose policy holds a hash
      Then the answer shall carry that policy unchanged

    Scenario: The policy every page is rendered with
      Given the SvelteKit options the five apps share
      Then pages may run scripts from the app itself, Adobe's PDF viewer and Pyodide, and no inline ones
      And pages may hold no plugin, no other base address and no frame on another site

    Scenario: Nothing the apps load is left out
      When the scripts and stylesheets the product code loads from other sites are listed
      Then the policy allows each of them
