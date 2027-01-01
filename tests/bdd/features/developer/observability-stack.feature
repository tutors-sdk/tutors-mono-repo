Feature: The observability stack stays on the operator's machine
  As an operator
  I want Prometheus and Grafana to answer only on the machine I start them on
  So that nobody else on my network can read them or sign in with the first password

  @rule-1010 @ears-state-driven
  Rule: While no bind address is set, Tutors shall publish the observability stack's ports on the loopback address only.

    @active
    Scenario: The stack is started without settings
      Given no bind address is set for the observability stack
      When the operator starts the observability stack
      Then every published port is bound to "127.0.0.1"

    @inactive
    Scenario: The operator opens the stack to other machines
      Given the bind address of the observability stack is "0.0.0.0"
      When the operator starts the observability stack
      Then every published port is bound to "0.0.0.0"
