@developer
Feature: A Tutors release another project can install
  As Tutors Studio, which carries a Tutors release inside its installer
  I want each release to say in one file what it carries, where to download each part and its SHA-256
  So that Studio takes a Tutors release as a dependency, pins it and installs it without knowing how it was built

  Issue #621. release-assets.yml runs on a published release (and from release-dispatch.yml for a candidate):
  it attaches the static reader (Rule 0776) and the tutors program (Rule 0778), then tutors-release.json.

  @rule-0790 @ears-event-driven
  Rule: When a Tutors release is published, tutors shall attach tutors-release.json naming the release's version, tag and commit, the tutors npm package and the Node it was made with, and every attached part with its download address and SHA-256.

    Scenario: The manifest names each part with its address and sum
      Given the release "v17.2.0" at commit "556c7f2" of "tutors-sdk/tutors-mono-repo"
      And it carries the static reader and the tutors program for every target, each with its sums file
      When its manifest is written
      Then the manifest names Tutors "17.2.0", the program "tutors@5.4.0" and Node "26.13.0"
      And it lists the parts "reader", "tutors-aarch64-apple-darwin", "tutors-x86_64-apple-darwin", "tutors-x86_64-pc-windows-msvc" and "tutors-x86_64-unknown-linux-gnu"
      And the part "reader" is downloaded from "https://github.com/tutors-sdk/tutors-mono-repo/releases/download/v17.2.0/tutors-reader-static-17.2.0.tar.gz" with the SHA-256 its sums file gives
      And the part "tutors-x86_64-pc-windows-msvc" names its target "x86_64-pc-windows-msvc"

    Scenario: A candidate's manifest says it is a prerelease
      Given the release "v17.2.0-rc.1" at commit "556c7f2" of "tutors-sdk/tutors-mono-repo"
      And it carries the static reader and the tutors program for every target, each with its sums file
      When its manifest is written
      Then the manifest says it is a prerelease

    Scenario: The release workflow writes the manifest after both parts are attached
      Given the release assets workflow
      Then it calls the static reader and tutors program workflows for the release's tag
      And it writes and attaches tutors-release.json only after both are attached
      And the release candidate dispatch calls it for the candidate's tag

  @rule-0791 @ears-unwanted
  Rule: If a sums file lists a part that the release does not carry, or two sums files list the same part, then tutors shall refuse to attach tutors-release.json, naming each such part.

    Scenario: A part that was not attached is named
      Given the release "v17.2.0" at commit "556c7f2" of "tutors-sdk/tutors-mono-repo"
      And it carries the static reader and the tutors program for every target, each with its sums file
      But the asset "tutors-x86_64-pc-windows-msvc.exe" was not attached
      When its manifest is written
      Then writing fails, naming "tutors-x86_64-pc-windows-msvc.exe: listed by tutors-17.2.0.SHA256SUMS but not attached to v17.2.0"

    Scenario: A part two sums files list is named
      Given the release "v17.2.0" at commit "556c7f2" of "tutors-sdk/tutors-mono-repo"
      And it carries the static reader and the tutors program for every target, each with its sums file
      But "extra-17.2.0.SHA256SUMS" also lists "tutors-reader-static-17.2.0.tar.gz"
      When its manifest is written
      Then writing fails, naming "tutors-reader-static-17.2.0.tar.gz: listed by both extra-17.2.0.SHA256SUMS and tutors-reader-static-17.2.0.SHA256SUMS"

  @rule-0792 @ears-ubiquitous
  Rule: Tutors shall name each release part's sums file after the part and the release version, so that no two release workflows attach a file of the same name.

    Scenario: The reader and the tutors program have their own sums files
      Given the release assets workflow
      Then the static reader's sums file is "tutors-reader-static-17.2.0.SHA256SUMS" for version "17.2.0"
      And the tutors program's sums file is "tutors-17.2.0.SHA256SUMS" for version "17.2.0"
      And no release workflow attaches a file named "SHA256SUMS"

  @rule-0793 @ears-optional
  Rule: Where the STUDIO_DISPATCH_TOKEN secret is set, tutors shall send Tutors Studio a tutors-release repository dispatch naming the tag and the address of tutors-release.json once a final release carries it.

    @active
    Scenario: With the secret, Studio is told about a final release, never a candidate
      Given the release assets workflow
      Then its Studio job waits for the manifest and skips a tag with a hyphen
      And it sends the "tutors-release" event to "tutors-sdk/tutors-studio" with the tag and the manifest's address

    @inactive
    Scenario: Without the secret, the run says Studio was not told and succeeds
      Given the release assets workflow
      Then its Studio job reads the token from the STUDIO_DISPATCH_TOKEN secret
      And with no token it gives a notice and sends nothing

  @rule-0898 @ears-event-driven
  Rule: When a Tutors release's parts and tutors-release.json are attached, tutors shall attach tutors-X.Y.Z.sigstore.json, a Sigstore-signed build provenance attestation for every part, every sums file and tutors-release.json, and record it for gh attestation verify.

    Scenario: The release workflow attests every part once the manifest is attached
      Given the release assets workflow
      Then its provenance job waits for the manifest and attests the sums files, the parts they list and the manifest
      And it may sign and record the attestation, and nothing else beyond writing to the release
      And it verifies the attestation before attaching the bundle as "tutors-${TAG#v}.sigstore.json"
      And the release candidate dispatch lets it sign and record the attestation
