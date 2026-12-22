@instructor
Feature: Starting a course from topics
  As a lecturer new to Tutors
  I want to make a course by naming its topics and what is in each
  So that I have a course students can open, the shape of tutors-starter, before I have learnt how Tutors lays out folders

  The starter course is @tutors/tutors-create's ./starter (src/course/creation/src/starter.ts), the shape Tutors
  Studio's starter wizard makes. The reader's /create page asks the questions and its server builds the .zip
  (src/apps/reader/src/routes/(create)/create/course.zip/+server.ts). Only words are sent: the lecturer adds PDFs after.

  @rule-0811 @ears-ubiquitous
  Rule: Tutors shall make a starter course as tutors-create's course root, a README, and one topic-NN folder at the course root per topic, holding the topic's card page and, for each card, a talk-NN folder for slides, a tutorial-NN folder for a lab sheet or a web-NN folder with its weburl for a link, with no unit, side unit or calendar.

    Scenario: Two topics with slides, a lab sheet and a link
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      And a second topic "HTML"
      When the starter course's files are made
      Then the course's files shall be exactly "course.md; properties.yaml; netlify.toml; .gitignore; README.md; topic-01-getting-started/topic.md; topic-01-getting-started/talk-01-welcome/welcome.md; topic-01-getting-started/tutorial-01-setting-up/setting-up.md; topic-01-getting-started/web-01-the-docs/the-docs.md; topic-01-getting-started/web-01-the-docs/weburl; topic-02-html/topic.md; topic-02-html/talk-01-slides/slides.md"
      And the file "topic-01-getting-started/web-01-the-docs/weburl" shall hold "https://tutors.dev"

  @rule-0812 @ears-optional
  Rule: Where a lecturer chooses an icon for a starter course's card, tutors shall write that Iconify name to the card page's settings, or to properties.yaml for the course's own card.

    @active
    Scenario: The course and a topic with their own icons
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      And the course's icon is "fluent-color:code-24" and the topic's is "fluent-color:globe-24"
      When the starter course's files are made
      Then the file "properties.yaml" shall hold 'type: "fluent-color:code-24"'
      And the file "topic-01-getting-started/topic.md" shall hold 'type: "fluent-color:globe-24"'

    @inactive
    Scenario: No icons chosen
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      When the starter course's files are made
      Then the file "properties.yaml" shall hold 'type: "fluent-color:book-open-lightbulb-24"'
      And the file "topic-01-getting-started/topic.md" shall be "# Getting started\n"

  @rule-0813 @ears-event-driven
  Rule: When the reader is asked for a starter course's .zip, the reader shall build it on its server from the lecturer's answers alone and answer a .zip of one folder named for the course, for which tutors validate reports no error and a V023 warning for each folder waiting for its PDF.

    Scenario: The .zip of a course with slides, a lab sheet and a link
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      When the reader is asked for its .zip
      Then the answer shall be a .zip named "web-development.zip"
      And every file in it shall be under "web-development/"
      And tutors validate shall find exactly "V023 warn topic-01-getting-started/talk-01-welcome; V023 warn topic-01-getting-started/tutorial-01-setting-up" in it

  @rule-0814 @ears-unwanted
  Rule: If a starter course's answers have no course name, a topic or card with no title, a link with no web address, an icon that is not an Iconify name, or more topics or cards than a starter course holds, then the reader shall answer 422 naming each problem where it is and send no .zip.

    Scenario: A course with no name and a link with no address
      Given a starter course "" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to ""
      When the reader is asked for its .zip
      Then the answer shall be 422 naming "Give the course a name with at least one letter or number." and "Give the link in topic 1 a web address starting https:// or http://."

    Scenario: A request that is not answers at all
      When the reader is asked for a .zip with the body "[1, 2]"
      Then the answer's status shall be 400

  @rule-0815 @ears-ubiquitous
  Rule: Tutors shall write into a starter course's README.md each folder that waits for a PDF, with the card it is for, and the Tutors Studio installers for Mac, Windows and Linux.

    Scenario: The README of a course with slides and a lab sheet
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      When the starter course's files are made
      Then the file "README.md" shall hold each of '`topic-01-getting-started/talk-01-welcome/`: the slides for "Welcome"; `topic-01-getting-started/tutorial-01-setting-up/`: the lab sheet for "Setting up"; Tutors-Studio-macOS.dmg; Tutors-Studio-Windows-setup.exe; Tutors-Studio-Linux.deb'

  @rule-0816 @ears-state-driven
  Rule: While the reader has no server, as in the static build Tutors Studio carries, the reader shall build a starter course's .zip in the browser from the same answers instead.

    @active
    Scenario: The server's route is not there
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      And the reader's server answers 404
      When the page asks for the .zip
      Then the page shall have a .zip named "web-development.zip" holding "web-development/topic-01-getting-started/web-01-the-docs/weburl"

    @inactive
    Scenario: The server builds it
      Given a starter course "Web Development" with a topic "Getting started" holding slides "Welcome", a lab sheet "Setting up" and a link "The docs" to "https://tutors.dev"
      And the reader's server answers with its .zip
      When the page asks for the .zip
      Then the page shall have the server's .zip
