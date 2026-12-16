@developer
Feature: The next release's claims, proposed from the Main to RC forecast
  As a release captain
  I want the claims the nightly forecast has already traced to their PRs opened as one pull request
  So that release/claims.yaml is ready before the cut and nobody writes it by hand

  Issue #679. 18.0.0 was cut with `claims: []` and its release run failed on 250 unclaimed differences the forecasts
  had already traced to the PRs that made them. Since harness 1.68.0 each kept Main to RC forecast carries the claims it
  proposes (claims-proposed.yaml and claims-proposed.json on the harness's main-preview branch).
  release-claims-proposal.yml reads the newest one (tools/scripts/release-claims-proposal.ts).

  @rule-0841 @ears-event-driven
  Rule: When the newest Main to RC forecast proposes a change to release/claims.yaml, tutors shall write the proposed file to release/claims.yaml on the claims/next branch and open or update one pull request that names each added claim's PR, each claim taken out and each cause no PR explains.

    Scenario: A forecast's traced claims become one pull request
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" adds a claim traced to "#654" and leaves 1 cause no PR explains
      When the proposal is planned
      Then a pull request titled "chore(release): claims for the next release from Main to RC sha-378ff0d" shall be opened with the proposed file
      And its body shall name "#654" and the cause no PR explains

  @rule-0842 @ears-unwanted
  Rule: If release/claims.yaml on main is not the file the newest forecast judged, then tutors shall open no claims pull request and say that main's claims changed since the forecast.

    Scenario: Main's claims moved after the forecast
      Given main's release/claims.yaml has changed since the forecast judged it
      And the newest forecast "sha-378ff0d" adds a claim traced to "#654" and leaves 0 causes no PR explains
      When the proposal is planned
      Then no pull request shall be opened, because "release/claims.yaml on main has changed since the forecast judged it"

  @rule-0843 @ears-unwanted
  Rule: If the newest Main to RC forecast proposes no change to release/claims.yaml, or proposes nothing, then tutors shall open no claims pull request and say why.

    Scenario: Nothing to add or take out
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" proposes no change and leaves 2 causes no PR explains
      When the proposal is planned
      Then no pull request shall be opened, because "proposes no change to release/claims.yaml: 2 cause(s) need a person"

    Scenario: A forecast kept before the harness proposed claims
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast carries no proposal
      When the proposal is planned
      Then no pull request shall be opened, because "proposes no claims"

  @rule-0844 @ears-unwanted
  Rule: If the proposed release/claims.yaml fails pnpm check:release-claims, then tutors shall open no claims pull request and name what the check refuses.

    Scenario: A proposed claim the check refuses
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" proposes a claim whose reason is "see PR #654"
      When the proposal is planned
      Then no pull request shall be opened, because "would fail pnpm check:release-claims"
