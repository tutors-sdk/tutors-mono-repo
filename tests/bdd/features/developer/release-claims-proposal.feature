@developer
Feature: The next release's claims, applied to the release pull request from the Main to RC forecast
  As a release captain
  I want the claims the nightly forecast has already traced to their PRs applied to the release pull request
  So that release/claims.yaml is ready when the candidate is cut and nobody writes the traced claims by hand

  Issue #679. 18.0.0 was cut with `claims: []` and its release run failed on 250 unclaimed differences the forecasts
  had already traced to the PRs that made them. Since harness 1.68.0 each kept Main to RC forecast carries the claims it
  proposes (claims-proposed.yaml and claims-proposed.json on the harness's main-preview branch). release-please.yml's
  claims job reads the newest one (tools/scripts/release-claims-proposal.ts) and writes it to the release pull request's
  branch, release-please--branches--main--components--tutors. Merging the release pull request, behind its "Release gate", is the review.
  Causes no PR explains still need a claim written by hand, in a pull request to main.

  @rule-0841 @ears-event-driven
  Rule: When the newest Main to RC forecast proposes a change to release/claims.yaml, tutors shall write the proposed file to release/claims.yaml on the release pull request's branch and keep one comment on the release pull request that names each added claim's PR, each claim taken out and each cause no PR explains.

    Scenario: A forecast's traced claims are applied to the release pull request
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" adds a claim traced to "#654" and leaves 1 cause no PR explains
      When the proposal is planned
      Then the proposed file shall be applied with the message "chore(release): claims from the Main to RC forecast sha-378ff0d"
      And the comment shall name "#654", the cause no PR explains and the forecast

    Scenario: The release-please workflow applies the claims after each rewrite, on its schedule and by hand
      Given the release-please workflow
      Then it runs at "23 6 * * *" and "23 17 * * *" and by hand, where only its claims job runs
      And its claims job runs after the pull request job and before the stamp job
      And it plans against main's release/claims.yaml and writes the branch's file through the contents API only when it differs
      And it finds its one comment by the marker the script writes

  @rule-0842 @ears-unwanted
  Rule: If release/claims.yaml on main is not the file the newest forecast judged, then tutors shall apply no claims to the release pull request and say that it waits for the next forecast.

    Scenario: Main's claims moved after the forecast
      Given main's release/claims.yaml has changed since the forecast judged it
      And the newest forecast "sha-378ff0d" adds a claim traced to "#654" and leaves 0 causes no PR explains
      When the proposal is planned
      Then no claims shall be applied, because "release/claims.yaml on main has changed since the forecast judged it"
      And the comment shall say "Waiting for the next forecast"

  @rule-0843 @ears-unwanted
  Rule: If the newest Main to RC forecast proposes no change to release/claims.yaml, or proposes nothing, then tutors shall apply no claims to the release pull request and say why.

    Scenario: Nothing to add or take out
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" proposes no change and leaves 2 causes no PR explains
      When the proposal is planned
      Then no claims shall be applied, because "proposes no change to release/claims.yaml: 2 cause(s) need a person"

    Scenario: A forecast kept before the harness proposed claims
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast carries no proposal
      When the proposal is planned
      Then no claims shall be applied, because "proposes no claims"

  @rule-0844 @ears-unwanted
  Rule: If the proposed release/claims.yaml fails pnpm check:release-claims, then tutors shall apply no claims to the release pull request and name what the check refuses.

    Scenario: A proposed claim the check refuses
      Given main's release/claims.yaml is the file the forecast judged
      And the newest forecast "sha-378ff0d" proposes a claim whose reason is "see PR #654"
      When the proposal is planned
      Then no claims shall be applied, because "would fail pnpm check:release-claims"
