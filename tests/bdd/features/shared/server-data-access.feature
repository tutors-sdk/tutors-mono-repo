Feature: Student data goes through the reader's server
  As a student
  I want only the reader's server, acting for my signed-in session, to read and change my data
  So that nobody holding the public anon key can download or rewrite it

  Background:
    Given the course "web-dev-101" is published with 2 labs and "eve" as its educator

  @rule-0071 @ears-unwanted
  Rule: If a request to record, read or change a student's data reaches the reader without a signed-in session, then the reader shall answer 401 and read or write no row.

    Scenario: An anonymous page load is refused
      Given nobody is signed in to the reader
      When the browser posts a page load of the first lab of "web-dev-101" naming the student "alice"
      Then the reader answers 401
      And no row is read from or written to the database

    Scenario: An anonymous request for a course's time data is refused
      Given "alice", "bob" and "carol" have learning records and calendar rows in "web-dev-101"
      And nobody is signed in to the reader
      When the browser asks the reader for the time data of "web-dev-101"
      Then the reader answers 401
      And no row is read from or written to the database

  @rule-0072 @ears-ubiquitous
  Rule: The reader shall store a signed-in student's learning records, calendar, sentiment, online status and shared presence under the GitHub login of the session, whatever student id the request names.

    Scenario: A request naming another student is stored under the session's login
      Given "Alice" is signed in to the reader
      When the browser posts a page load of the first lab of "web-dev-101" naming the student "bob"
      And the browser sets the sentiment "confident" and the online status "offline" naming the student "bob"
      And the browser shares presence on the first lab of "web-dev-101" naming the student "bob"
      Then the learning record, calendar row and presence row are stored under "alice"
      And the user row of "alice" has the sentiment "confident" and the online status "offline"
      And nothing is stored under "bob"

    Scenario: A signed-in student's lab visit reaches the database only through the reader's server
      Given "Alice" is signed in to the reader
      When "Alice" opens the first lab of "web-dev-101"
      Then the learning record and calendar row are stored under "alice"
      And no row was written with the browser's anon key

  @rule-0065 @ears-unwanted
  Rule: If a signed-in user who is not an educator of a course asks the reader to lock or unlock its content, then the reader shall answer 403 and leave the course's locks unchanged.

    Scenario: A student cannot lock a course's content
      Given "Alice" is signed in to the reader
      When the browser asks the reader to lock the first lab of "web-dev-101"
      Then the reader answers 403
      And "web-dev-101" has no content locks

    Scenario: The course's educator can lock its content
      Given "Eve" is signed in to the reader
      When the browser asks the reader to lock the first lab of "web-dev-101"
      Then the reader answers 204
      And the first lab of "web-dev-101" is locked by "eve"

  @rule-0073 @ears-unwanted
  Rule: If the reader cannot read a course's educators from its host and holds no copy read within the last hour, then the reader shall answer 503 to a request that needs them and leave the course's locks unchanged.

    Scenario: The course host is down and the reader never read the course
      Given the course "maths-101" is published with "eve" as its educator
      And the host of "maths-101" is unreachable
      And "Eve" is signed in to the reader
      When the browser asks the reader to lock the first lab of "maths-101"
      Then the reader answers 503
      And "maths-101" has no content locks

    Scenario: The course host is down and the reader's copy is older than an hour
      Given the course "maths-102" is published with "eve" as its educator
      And the reader read the educators of "maths-102" 90 minutes ago
      And the host of "maths-102" is unreachable
      And "Eve" is signed in to the reader
      When the browser asks the reader to lock the first lab of "maths-102"
      Then the reader answers 503
      And "maths-102" has no content locks

  @rule-0074 @ears-state-driven
  Rule: While a course's host is unreachable, the reader shall decide who teaches the course from the copy of its educators it read within the last hour.

    @active
    Scenario: An educator locks content while the course host is briefly down
      Given the course "maths-103" is published with "eve" as its educator
      And the reader read the educators of "maths-103" 10 minutes ago
      And the host of "maths-103" is unreachable
      And "Eve" is signed in to the reader
      When the browser asks the reader to lock the first lab of "maths-103"
      Then the reader answers 204
      And the first lab of "maths-103" is locked by "eve"

    @inactive
    Scenario: With the course host up, a removed educator loses the lock at once
      Given the course "maths-104" is published with "eve" as its educator
      And the reader read the educators of "maths-104" 10 minutes ago
      And "maths-104" is republished without "eve" as an educator
      And "Eve" is signed in to the reader
      When the browser asks the reader to lock the first lab of "maths-104"
      Then the reader answers 403
      And "maths-104" has no content locks

  @rule-1007 @ears-unwanted
  Rule: If a course's published tutors.json is larger than 16 MiB, then the reader shall stop reading it at that size and answer 503 to a request that needs it.

    Scenario: A course that never stops sending is given up on
      Given the host of "endless-101" answers with a tutors.json that never ends
      And "Alice" is signed in to the reader
      When the browser saves a shared drawing on the whiteboard of "endless-101"
      Then the reader answers 503
      And the reader read at most 17 MiB of "endless-101"
      And no whiteboard scene is stored

  @rule-1008 @ears-unwanted
  Rule: If a course's host redirects its tutors.json to an address inside the reader's own network, then the reader shall answer as it does for a course that is not published, without requesting that address.

    Scenario Outline: A redirect into the reader's network is not followed
      Given the host of "bounce-101" redirects its tutors.json to "<address>"
      And "Alice" is signed in to the reader
      When the browser saves a shared drawing on the whiteboard of "bounce-101"
      Then the reader answers with status <status>
      And the reader requested nothing from "<address>"

      Examples:
        | address                                        | status |
        | https://supabase.db.svc.cluster.local/x.json   | 404    |
        | https://kubernetes.default.svc/x.json          | 404    |
        | https://metadata.google.internal./x.json       | 404    |
        | https://127.0.0.1/x.json                       | 404    |

  @rule-1013 @ears-event-driven
  Rule: When a visit to a course is recorded, the reader shall keep at most the first 300 characters of the course's title and of its credits.

    Scenario: A very long title and credits are cut short
      Given the course "wordy-101" is published with a title and credits of 5000 characters
      When the browser reports a visit to "wordy-101"
      Then the reader answers 204
      And the catalogue record of "wordy-101" holds a title and credits of 300 characters

  @rule-0066 @ears-state-driven
  Rule: While a signed-in viewer is not an educator of a course, the reader shall return the course's time data with every other student's id replaced by a pseudonym and without any other student's name, avatar, sentiment or online status.

    @active
    Scenario: A student sees their own time and anonymous classmates
      Given "alice", "bob" and "carol" have learning records and calendar rows in "web-dev-101"
      And "Carol" is signed in to the reader
      When the browser asks the reader for the time data of "web-dev-101"
      Then the reader answers 200
      And the time data holds the rows of "carol" under "carol"
      And the time data holds the other students' rows under 2 pseudonyms that are not their logins
      And the time data names no student other than "carol"

    @inactive
    Scenario: The course's educator sees every student by name
      Given "alice", "bob" and "carol" have learning records and calendar rows in "web-dev-101"
      And "Eve" is signed in to the reader
      When the browser asks the reader for the time data of "web-dev-101"
      Then the reader answers 200
      And the time data holds the rows of "alice", "bob" and "carol" with their names and avatars

  @rule-0075 @ears-event-driven
  Rule: When a viewer who is not an educator of a course asks for its time data again, the reader shall give the other students pseudonyms that differ from the ones it gave before.

    Scenario: Pseudonyms do not link one answer to the next
      Given "alice", "bob" and "carol" have learning records and calendar rows in "web-dev-101"
      And "Carol" is signed in to the reader
      When the browser asks the reader for the time data of "web-dev-101" twice
      Then each answer gives every other student one pseudonym across its calendar and learning records
      And no pseudonym in the second answer appears in the first

  @rule-1009 @ears-unwanted
  Rule: If a signed-in user whom a course's whitelist does not admit asks the reader for its time data, then the reader shall answer 403 and read no row.

    Scenario: A student the whitelist leaves out is refused
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "bob" has learning records and calendar rows in "closed-course"
      And "Alice" is signed in to the reader
      When the browser asks the reader for the time data of "closed-course"
      Then the reader answers 403
      And no row is read from or written to the database

    Scenario: A whitelisted student sees their own time
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "bob" has learning records and calendar rows in "closed-course"
      And "Bob" is signed in to the reader
      When the browser asks the reader for the time data of "closed-course"
      Then the reader answers 200
      And the time data holds the rows of "bob" under "bob"

  @rule-0067 @ears-event-driven
  Rule: When a viewer opens a course in the time dashboard, the time dashboard shall load the course's time data from the reader's API with the viewer's reader session instead of from the database.

    Scenario: A lecturer opens a course in the time dashboard
      Given "alice" and "bob" have learning records and calendar rows in "web-dev-101"
      And "Eve" is signed in to the reader
      When "Eve" opens "web-dev-101" in the time dashboard
      Then the time dashboard asked the reader for "/api/time/web-dev-101" with the viewer's reader session
      And the time dashboard's calendar lists "Alice" and "Bob"
      And the time dashboard read nothing from the database directly

  @rule-0068 @ears-state-driven
  Rule: While a student is signed in, the reader shall save the student's edits to a whiteboard learning object in a room that only that student's session can read or overwrite.

    @active
    Scenario: Each signed-in student's whiteboard edits are saved in their own room
      Given "Alice" is signed in to the reader
      And "Alice" has saved a drawing on the whiteboard of the first lab of "web-dev-101"
      When "Bob" is signed in to the reader
      And "Bob" saves a drawing on the whiteboard of the first lab of "web-dev-101"
      Then the whiteboard of the first lab holds the drawing of "Alice" for "alice" and the drawing of "Bob" for "bob"
      And the reader gives "Bob" back only the drawing of "Bob"
      And a public shared route cannot read "Alice"'s personal drawing
      And the database gives the anon key no policy on whiteboard_scenes

    @inactive
    Scenario: An anonymous visitor's whiteboard edits are not saved
      Given nobody is signed in to the reader
      When the browser saves a drawing on the whiteboard of the first lab of "web-dev-101"
      Then the reader answers 401
      And no whiteboard scene is stored

  @rule-0903 @ears-unwanted
  Rule: If a request body sent to the reader's server is larger in bytes than the route's limit, then the reader shall answer 413 and write no row.

    Scenario: A whiteboard save of three-byte characters one byte over the limit is refused
      Given "Alice" is signed in to the reader
      When "Alice" saves a whiteboard drawing on the first lab of "web-dev-101" whose body is 1 byte over the limit in three-byte characters
      Then the reader answers 413
      And no whiteboard scene is stored

    Scenario: A whiteboard save that declares a length over the limit is refused
      Given "Alice" is signed in to the reader
      When "Alice" saves a small whiteboard drawing on the first lab of "web-dev-101" whose declared length is 1 byte over the limit
      Then the reader answers 413
      And no whiteboard scene is stored

    Scenario: A whiteboard save of ASCII characters exactly at the limit is accepted
      Given "Alice" is signed in to the reader
      When "Alice" saves a whiteboard drawing on the first lab of "web-dev-101" whose body is exactly the limit in ASCII characters
      Then the reader answers 204
      And the whiteboard of the first lab holds the drawing of "Alice" for "alice"

  @rule-0893 @ears-unwanted
  Rule: If a request to save a shared whiteboard names a course that is not published, or one whose whitelist does not admit the signed-in user, then the reader shall answer 404 or 403 and store no scene.

    Scenario: A shared board of a course that is not published is not saved
      Given "Alice" is signed in to the reader
      When the browser saves a shared drawing on the whiteboard of the first lab of "not-a-published-course"
      Then the reader answers 404
      And no whiteboard scene is stored

    Scenario: A student the whitelist leaves out cannot save the course's shared board
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "Alice" is signed in to the reader
      When the browser saves a shared drawing on the whiteboard of the first lab of "closed-course"
      Then the reader answers 403
      And no whiteboard scene is stored

    Scenario: A whitelisted student saves the course's shared board
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "Bob" is signed in to the reader
      When the browser saves a shared drawing on the whiteboard of the first lab of "closed-course"
      Then the reader answers 204
      And the shared whiteboard of the first lab of "closed-course" holds the drawing of "Bob"

  @rule-0894 @ears-unwanted
  Rule: If a visitor whom a course's whitelist does not admit asks for one of its shared whiteboards, then the reader shall answer 401 or 403 and return no scene.

    Scenario Outline: A visitor the whitelist leaves out cannot read the shared board
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "Bob" is signed in to the reader
      And the browser saves a shared drawing on the whiteboard of the first lab of "closed-course"
      When "<visitor>" asks for the shared whiteboard of the first lab of "closed-course"
      Then the reader answers with status <status>
      And the answer holds no scene

      Examples:
        | visitor              | status |
        | a signed-out visitor | 401    |
        | Alice                | 403    |

    Scenario: Anyone can read the shared board of a course open to everyone
      Given "Bob" is signed in to the reader
      And the browser saves a shared drawing on the whiteboard of the first lab of "web-dev-101"
      When "a signed-out visitor" asks for the shared whiteboard of the first lab of "web-dev-101"
      Then the reader answers 200
      And the answer holds the drawing of "Bob"

  @rule-0895 @ears-ubiquitous
  Rule: The reader shall store the shared whiteboard of each course and learning object in a room that no other course or learning object shares.

    Scenario Outline: Shared boards of different courses or learning objects are stored apart
      Given the course "<first course>" is published with "eve" as its educator
      And the course "<second course>" is published with "eve" as its educator
      And "Bob" is signed in to the reader
      When the browser saves shared drawings on "<first route>" of "<first course>" and on "<second route>" of "<second course>"
      Then 2 shared whiteboard scenes are stored
      And the reader gives back each drawing for its own course and route

      Examples:
        | first course | first route            | second course | second route              |
        | web-dev      | /whiteboard/web-dev/t/a.b | web-dev    | /whiteboard/web-dev/t/a-b |
        | web-dev      | /whiteboard/web-dev/t/a/b | web-dev    | /whiteboard/web-dev/t/a-b |
        | web-dev      | 101//whiteboard/x         | web-dev-101 | /whiteboard/x             |

  @rule-0069 @ears-ubiquitous
  Rule: Tutors shall give the anon key no read access to the rows of app_errors.

    Scenario: A browser can report an error but cannot read the error log
      When the database is built from operate/supabase/migrations in order
      Then a policy lets the anon key insert into app_errors
      And no policy lets the anon key read app_errors
      And the error counts the health checks read run as the function's owner and return only app, level and count

  @rule-0070 @ears-event-driven
  Rule: When a visitor opens the catalogue, the catalogue shall show the number of students without reading any student's profile.

    Scenario: The student count comes from a count, not from the profiles
      Given 3 students have course-visit profiles
      When a visitor opens the catalogue
      Then the catalogue shows 3 students
      And no student's profile was read

  @rule-0917 @ears-unwanted
  Rule: If a request to save a personal whiteboard names a course that is not published, or one whose whitelist does not admit the signed-in user, then the reader shall answer 404 or 403 and store no scene.

    Scenario: A personal board of a course that is not published is not saved
      Given "Alice" is signed in to the reader
      When the browser saves a personal drawing on the whiteboard of the first lab of "not-a-published-course"
      Then the reader answers 404
      And no whiteboard scene is stored

    Scenario: A student the whitelist leaves out cannot save a personal board of the course
      Given the course "closed-course" needs sign-in and admits "eve" as its educator and "bob" from its whitelist
      And "Alice" is signed in to the reader
      When the browser saves a personal drawing on the whiteboard of the first lab of "closed-course"
      Then the reader answers 403
      And no whiteboard scene is stored

  @rule-0918 @ears-unwanted
  Rule: If a signed-in student who holds 50 personal whiteboards saves a personal whiteboard they do not yet hold, then the reader shall answer 409 and store no scene.

    Scenario: A 51st personal board is not saved
      Given "Alice" is signed in to the reader
      And "alice" holds 50 personal whiteboards
      When the browser saves a personal drawing on the whiteboard of the first lab of "web-dev-101"
      Then the reader answers 409
      And "alice" has 50 personal whiteboards stored

    Scenario: A board already held is still saved at the limit
      Given "Alice" is signed in to the reader
      And "alice" holds 50 personal whiteboards, one of them on the first lab of "web-dev-101"
      When the browser saves a personal drawing on the whiteboard of the first lab of "web-dev-101"
      Then the reader answers 204
      And "alice" has 50 personal whiteboards stored

    Scenario: Another student's boards do not count
      Given "Bob" is signed in to the reader
      And "alice" holds 50 personal whiteboards
      When the browser saves a personal drawing on the whiteboard of the first lab of "web-dev-101"
      Then the reader answers 204
      And "bob" has 1 personal whiteboards stored

  @rule-1014 @ears-unwanted
  Rule: If a signed-in student sends more than 120 analytics events within a minute, then the reader shall answer 429 to the rest of that minute's events and record none of them.

    Scenario: The 121st event within a minute is refused
      Given "Alice" is signed in to the reader
      When the browser records 120 page loads of the first lab within a minute
      Then the reader answers 204
      When the browser records one more page load of the first lab
      Then the reader answers with status 429
      And the last page load reached no table

  @rule-1015 @ears-unwanted
  Rule: If a signed-in student saves whiteboards more than 60 times within a minute, then the reader shall answer 429 to the rest of that minute's saves and store none of them.

    Scenario: The 61st save within a minute is refused
      Given "Alice" is signed in to the reader
      When the browser saves a personal drawing 60 times within a minute
      Then the reader answers 204
      When the browser saves the drawing once more with another shape
      Then the reader answers with status 429
      And the stored drawing does not hold the other shape

  @rule-1016 @ears-unwanted
  Rule: If a course is visited more than 60 times within a minute, then the reader shall leave the rest of that minute's visits out of the course's visit count.

    Scenario: The 61st visit within a minute is not counted
      When the browser reports 61 visits to "web-dev-101" within a minute
      Then the reader answers 204
      And the visit count of "web-dev-101" is 60
