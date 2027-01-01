@student
Feature: A whiteboard runs only the reader's own scripts
  As a student drawing on a whiteboard
  I want the whiteboard to come from the reader and nowhere else
  So that another site cannot run code in my session

  The whiteboard's two pages sit in frames on the reader's own origin, so whatever they load can act as the student.
  src/apps/reader/whiteboard bundles Excalidraw, React and the Supabase client for them.

  @rule-1022 @ears-event-driven
  Rule: When a whiteboard opens, the reader shall load every script, style and font it needs from the reader's own site.

    Scenario Outline: A whiteboard page
      Given the whiteboard page "<page>"
      When its addresses are read
      Then every one is on the reader's own site
      And "<entry>" exports every name the page imports from it

      Examples:
        | page                   | entry     |
        | excalidraw-editor.html | editor.js |
        | excalidraw-viewer.html | viewer.js |

    Scenario: Excalidraw's fonts
      Given the bundle the whiteboard pages load
      When Excalidraw asks where its fonts are
      Then the answer is "/whiteboard-lib/"
