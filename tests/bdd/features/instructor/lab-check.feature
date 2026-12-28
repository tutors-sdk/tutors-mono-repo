@instructor
Feature: Checking that a lab can still be followed
  As an instructor
  I want one command that carries out my labs as a student would
  So that I find the step that no longer works before my class does

  The command is `npx tutors lab-check [folder]` (src/course/lab-check). It types the commands in the notes, puts
  each piece of code where a student would, starts the app and tries its pages and forms. It uses no AI model.

  @rule-1000 @ears-event-driven
  Rule: When an instructor runs tutors lab-check on a course folder, tutors shall carry out the steps of each lab in a new folder, print each problem it meets and exit with status 1 if there is a problem, else status 0.

    Scenario: A lab that works
      Given a course with a lab that builds a small site
      When the instructor runs tutors lab-check on it
      Then the output shall include "A student can follow this lab from start to finish."
      And the exit status shall be 0
      And the course folder shall be unchanged

    Scenario: A lab with a page that fails
      Given a course with a lab that builds a small site
      And the site's about page fails with "ReferenceError: nothing is not defined"
      When the instructor runs tutors lab-check on it
      Then the output shall include "Opening /about fails: ReferenceError: nothing is not defined"
      And the exit status shall be 1

  @rule-1001 @ears-event-driven
  Rule: When a step fails during tutors lab-check, tutors shall try its candidate fixes in copies of the student's project and report the first that gets past the failure, with the line of the notes to change.

    Scenario: A package has changed since the notes were written
      Given a course with a lab that builds a small site
      And the site needs version 5 of "lowdb" and students now get version "8.0.0"
      When the instructor runs tutors lab-check on it
      Then the report shall say "lowdb has changed since this was written"
      And the report shall give the fix "npm install lowdb@5", tried, at the line that installs "lowdb"

    Scenario: No fix is known
      Given a course with a lab that builds a small site
      And the site's about page fails with "ReferenceError: nothing is not defined"
      When the instructor runs tutors lab-check on it
      Then the report shall say "Opening /about fails"
      And the report shall give no fix

  @rule-1002 @ears-unwanted
  Rule: If a lab needs a database this computer does not have or a set-up wizard, then tutors shall stop checking that lab there and report it as checked in part, with the reason.

    Scenario: A lab that needs MongoDB
      Given a course with a lab that builds a small site
      And the site depends on "mongoose"
      When the instructor runs tutors lab-check on it
      Then the report shall say the lab was checked in part because "it needs a MongoDB database"
      And the exit status shall be 0

    Scenario: A lab that starts with a wizard
      Given a course with a lab whose first command is "npm create vite@latest"
      When the instructor runs tutors lab-check on it
      Then the report shall say the lab was checked in part because "a set-up wizard"
      And no command shall have been run

  @rule-1003 @ears-optional
  Rule: Where the option --read is chosen for tutors lab-check, tutors shall print what it takes each step to ask for and run none of the lab's commands.

    @active
    Scenario: Reading a lab without running it
      Given a course with a lab that builds a small site
      When the instructor runs tutors lab-check on it with "--read"
      Then the output shall include "01, line 21: run     npm install; npm start"
      And no command shall have been run

    @inactive
    Scenario: Following a lab
      Given a course with a lab that builds a small site
      When the instructor runs tutors lab-check on it
      Then the command "npm start" shall have been run

  @rule-1004 @ears-ubiquitous
  Rule: Tutors shall run a lab's commands with an empty home folder and without the instructor's environment variables, other than the ones that name a proxy, its certificate or an npm registry.

    Scenario: A token in the instructor's environment
      Given the instructor's environment has "GITHUB_TOKEN" set to "secret" and "HTTPS_PROXY" set to "http://proxy.example"
      When a lab's command prints its environment
      Then it shall print "HTTPS_PROXY=http://proxy.example"
      And it shall not print "secret"
      And its home folder shall be empty

  @rule-1005 @ears-unwanted
  Rule: If tutors lab-check cannot find a lab in the folder, then tutors shall print the reason and exit with status 3.

    Scenario: A folder with no labs
      Given a course with no labs
      When the instructor runs tutors lab-check on it
      Then the error output shall begin "No labs found in"
      And the exit status shall be 3
