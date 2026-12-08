@student
Feature: Whiteboard saving
  As a student
  I want my whiteboard edits to come back with their images when I reopen the board
  So that images I add or keep on a board are not lost

  Background:
    Given the course "web-dev-101" is published with a whiteboard lab
    And "Alice" is signed in to the reader

  @rule-0653 @ears-event-driven
  Rule: When a whiteboard scene is saved, the reader shall store every image file the scene's elements reference with the scene.

    Scenario: Editing a personal board keeps its existing image
      Given Alice's personal board holds a shape and the image "img-1"
      When Alice opens her personal board in the editor
      And Alice moves the shape and the editor sends the scene without its files
      Then the save reports "Drawing changes saved"
      And Alice's personal board holds the image "img-1" with its original bytes

    Scenario: An image whose file arrives after its element is saved
      Given the shared board is empty
      When Alice opens the shared board in the editor
      And Alice adds the image "img-1" and the editor sends the scene with its file
      Then the shared board holds the images "img-1" with their original bytes

    Scenario: Adding a second image keeps the first through repeated saves
      Given the shared board holds a shape and the image "img-1"
      When Alice opens the shared board in the editor
      And Alice adds the image "img-2" and the editor sends the scene with its file
      And Alice moves the shape and the editor sends the scene without its files
      Then the shared board holds the images "img-1, img-2" with their original bytes

    Scenario: A peer without the image file does not erase it
      Given the shared board holds a shape and the image "img-1"
      When a peer whose editor never loaded "img-1" moves the shape and saves the scene
      Then the shared board holds the images "img-1" with their original bytes

  @rule-0654 @ears-unwanted
  Rule: If a whiteboard scene is malformed or larger than 4 MiB, then the reader shall keep the last saved scene and report that the changes were not saved.

    Scenario: An oversize scene is not written
      Given Alice's personal board holds a shape and the image "img-1"
      When Alice opens her personal board in the editor
      And Alice adds a 5 MiB image "img-big" and the editor sends the scene with its file
      Then the save reports "This drawing is too large to save (the limit is 4 MiB). Remove an image or export your work."
      And Alice's personal board still holds only the image "img-1"

    Scenario: A malformed image file is not written
      Given Alice's personal board holds a shape and the image "img-1"
      When Alice opens her personal board in the editor
      And the editor sends a scene whose image file "img-2" has no data
      Then the save reports "Changes could not be saved. Keep this whiteboard open and export your work."
      And Alice's personal board still holds only the image "img-1"

    Scenario: The reader refuses a malformed save that skips the editor
      Given Alice's personal board holds a shape and the image "img-1"
      When a request saves Alice's personal board with an image file "img-2" that has no data
      Then the reader answers 400
      And Alice's personal board still holds only the image "img-1"
