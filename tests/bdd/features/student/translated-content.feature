@student @reader
Feature: Learning content in the student's language
  As a student who reads Tutors in my own language
  I want the controls around my learning content in that language too
  So that I can work through a quiz, notebook, talk or whiteboard without switching to English

  @rule-0955 @ears-ubiquitous
  Rule: The reader shall show the controls and messages of quizzes, notebooks, talks and whiteboards in the language the student selected.

    Scenario: A quiz in French
      Given a student reads Tutors in "fr"
      When the student opens a quiz of 2 questions
      Then the page reads "Question 1 sur 2"
      And the page offers the button "Suivant"
      And the page names the button "Aller à la question 2"

    Scenario: A quiz follows a change of language
      Given a student reads Tutors in "en"
      When the student opens a quiz of 2 questions
      And the student changes the language to "de"
      Then the page reads "Frage 1 von 2"

    Scenario: A notebook solution in Spanish
      Given a student reads Tutors in "es"
      When the student opens a notebook solution
      Then the page offers the button "Mostrar solución"

    Scenario: A talk in Italian
      Given a student reads Tutors in "it"
      When the student opens a talk
      Then the page reads "Lettore PDF"
      And the page reads "Apri l'originale"

    Scenario: A whiteboard in Irish
      Given a student reads Tutors in "ga"
      When the student opens a whiteboard
      Then the page offers the button "Cuir in eagar"
      And the page offers the button "Scáileán iomlán"
