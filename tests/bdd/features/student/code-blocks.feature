@student
Feature: Richer code blocks
  As a student reading a lab or a note
  I want code blocks that number, mark and name their lines, in a code style that suits the page
  So that I can follow the lines a lecturer is talking about

  # A lecturer writes these in the fence's info string, as most documentation sites do:
  #   ```js title="server.js" showLineNumbers {2,4-5}
  # and marks single lines with a comment at the end of the line:
  #   const port = 3000; // [!code ++]

  @rule-0824 @ears-optional
  Rule: Where a fenced code block asks for line numbers, the reader shall number every line of the block from the number given, or from 1.

    @active
    Scenario: A code block numbers its lines from the number given
      Given the code highlighter is loaded
      When a lecturer's "js" code block with "showLineNumbers=10" and 3 lines is rendered
      Then the code block shall number its lines starting at 10

    @inactive
    Scenario: A code block that does not ask for line numbers has none
      Given the code highlighter is loaded
      When a lecturer's "js" code block with "" and 3 lines is rendered
      Then the code block shall not number its lines

  @rule-0825 @ears-optional
  Rule: Where a fenced code block lists line numbers in braces, the reader shall highlight those lines.

    @active
    Scenario: The lines listed in braces are highlighted
      Given the code highlighter is loaded
      When a lecturer's "js" code block with "{1,3-4}" and 5 lines is rendered
      Then lines 1, 3 and 4 of the code block shall be highlighted

    @inactive
    Scenario: A code block with no braces highlights no line
      Given the code highlighter is loaded
      When a lecturer's "js" code block with "" and 5 lines is rendered
      Then no line of the code block shall be highlighted

  @rule-0826 @ears-optional
  Rule: Where a line of a fenced code block ends with a code mark comment, the reader shall show the line as highlighted, focused, added or removed without the comment.

    @active
    Scenario: Each code mark marks its line and disappears
      Given the code highlighter is loaded
      When a lecturer's "ts" code block marks its lines with "highlight", "focus", "++" and "--"
      Then the lines shall be shown as "highlighted", "focused", "diff add" and "diff remove"
      And the code block shall not show any "[!code" comment

    @inactive
    Scenario: A comment that is not a code mark stays in the code
      Given the code highlighter is loaded
      When a lecturer's "ts" code block ends a line with the comment "// keep me"
      Then no line of the code block shall be highlighted
      And the code block shall show the comment "// keep me"

  @rule-0827 @ears-optional
  Rule: Where a fenced code block gives a title, the reader shall show the title as the caption of the code block.

    @active
    Scenario: A titled code block shows its file name above the code
      Given the code highlighter is loaded
      When a lecturer's "js" code block with 'title="src/<server>.js"' and 2 lines is rendered
      Then the code block shall have the caption "src/&lt;server&gt;.js"

    @inactive
    Scenario: A code block with no title has no caption
      Given the code highlighter is loaded
      When a lecturer's "js" code block with "" and 2 lines is rendered
      Then the code block shall have no caption

  @rule-0828 @ears-event-driven
  Rule: When a student copies a code block that shows removed lines, the reader shall copy the code without the removed lines.

    Scenario: Copying a diff copies the code as it is after the change
      Given the code highlighter is loaded
      And a lecturer's "ts" code block marks its lines with "highlight", "focus", "++" and "--"
      When a student presses the code block's copy button
      Then the clipboard shall hold every line but the removed one, without any "[!code" comment

  @rule-0829 @ears-state-driven
  Rule: While the code style is Match light/dark, the reader shall colour code in GitHub Light on a light page and in Ayu Dark on a dark page.

    @active
    Scenario: Code carries both colours and the page's colour scheme picks one
      Given the code highlighter is loaded
      When a lecturer's "js" code block is rendered in the code style "auto"
      Then each coloured part of the code block shall carry its GitHub Light and its Ayu Dark colour
      And the page's light or dark colour scheme shall choose between them

    @inactive
    Scenario: A chosen code style keeps its colours on a light page
      Given the code highlighter is loaded
      When a lecturer's "js" code block is rendered in the code style "ayu-dark"
      Then the code block shall be coloured in "ayu-dark" alone

  @rule-0830 @ears-state-driven
  Rule: While a student has not chosen a code style, the reader shall use the code style Match light/dark.

    @active
    Scenario: A student who never chose a code style gets Match light/dark
      Given a student who has never chosen a code style
      When the reader starts
      Then the code style shall be "auto"

    @inactive
    Scenario: A student's chosen code style is kept
      Given a student who chose the code style "night-owl"
      When the reader starts
      Then the code style shall be "night-owl"

  @rule-0831 @ears-ubiquitous
  Rule: The reader shall offer every code style the code highlighter bundles, grouped as light and dark, after Match light/dark.

    Scenario: The code style menu lists every bundled style
      When a student opens the code style menu
      Then the first choice shall be "auto" named "Match light/dark"
      And the menu shall offer every code style the highlighter bundles, each in the light or dark group the highlighter gives it

  @rule-0832 @ears-event-driven
  Rule: When a student chooses a code style, the reader shall download that style's colours before showing code in it.

    Scenario: A newly chosen code style is downloaded, then used
      Given the code highlighter is loaded
      And the code highlighter has not downloaded the code style "dracula"
      When a student chooses the code style "dracula"
      Then the code highlighter shall have downloaded the code style "dracula"
      And a lecturer's "js" code block shall be coloured in "dracula" alone
