# release-publishing Specification

## Purpose

Publish traceable SemVer releases through one contributor command, keeping Git release metadata and multi-platform Docker images consistent and making partial publication recoverable.

## Requirements

### Requirement: One-command SemVer preparation
The project SHALL provide `just release patch|minor|major`. It SHALL derive the next stable SemVer from package.json, require matching lockfile versions, update all three version locations, and finalize nonempty Unreleased notes into a dated version section while retaining an empty Unreleased section. Invalid inputs or metadata SHALL be rejected before release mutation.

#### Scenario: Patch release
- **WHEN** the current package and lockfile version is 0.0.1 and a contributor requests a patch release
- **THEN** the new version is 0.0.2 in package.json and both lockfile version locations, and the Unreleased notes become a dated 0.0.2 section

#### Scenario: Minor or major release
- **WHEN** the current version is 1.2.3 and a contributor requests minor or major
- **THEN** the next version is respectively 1.3.0 or 2.0.0

#### Scenario: Reject invalid preparation
- **WHEN** the bump input is unsupported, versions disagree, notes are empty, or changelog structure is invalid
- **THEN** the command reports the specific error without changing release files or publishing anything

### Requirement: Release preflight and validation

A new release SHALL require a clean main branch equal to freshly fetched origin/main, configured Git identity, required tools and builder platforms, available registry authentication, and no pending release. It SHALL run the project validation through Just before changing release metadata, ordered so that unit tests, lint, and type checks run before browser tests, with browser tests that stub the API running in parallel and Radicale-backed browser tests running serially. Release-workflow tests SHALL run as part of validation only when files under `scripts/`, the `justfile`, or the Compose files changed since the most recent release tag, and always when no tag exists. Failed preflight or validation SHALL leave release files and remote resources unchanged.

#### Scenario: Dirty or stale source

- **WHEN** a contributor starts a release with uncommitted work, a different branch, or main differing from origin/main
- **THEN** the command reports the failed precondition without preparing or publishing a release

#### Scenario: Tests fail

- **WHEN** project validation fails during a new release
- **THEN** no release version changes, release commit, Git tag, or published image is created

#### Scenario: Missing platform support

- **WHEN** the available builder cannot build both required Linux architectures
- **THEN** the command fails explicitly rather than publishing a single-platform substitute

#### Scenario: Cheap failures surface first

- **WHEN** a unit test or lint rule fails during release validation
- **THEN** validation stops before any browser test starts

#### Scenario: Release machinery unchanged

- **WHEN** nothing under `scripts/`, the `justfile`, or the Compose files changed since the last release tag
- **THEN** validation skips the release-workflow tests and still runs every other suite

#### Scenario: Release machinery changed

- **WHEN** the release script changed since the last release tag
- **THEN** validation runs the release-workflow tests before the release proceeds

### Requirement: Scoped Git release publication
The release SHALL commit only package.json, package-lock.json, and CHANGELOG.md, include the required Copilot co-author trailer, and create an annotated vX.Y.Z tag at that commit. It SHALL push the release commit to origin/main and that tag atomically after verifying the versioned image. It SHALL not stage unrelated files, force-push, or push unrelated tags.

#### Scenario: Publish Git metadata
- **WHEN** versioned image verification succeeds
- **THEN** the release commit and its annotated tag are pushed together and the tag identifies the source used for the image

#### Scenario: Remote rejects publication
- **WHEN** the remote rejects the atomic release push
- **THEN** the release reports failure, preserves the verified image and local release metadata for recovery, and does not advance latest

### Requirement: Versioned multi-platform image

Each release SHALL build the production image locally and publish zhihanl43/zkoyomi:X.Y.Z for linux/amd64 and linux/arm64. The application build and runtime dependency installation MAY run once on the build platform and be copied into each architecture image, provided no runtime dependency contains platform-specific native code; the build SHALL fail if one does. The image SHALL identify its package version and release source commit. The workflow SHALL verify the registry digest, required runtime platform manifests, and provenance before Git publication, without including runtime credentials in the build.

#### Scenario: Verify a published version

- **WHEN** a production image is pushed for a release
- **THEN** its registry manifest provides both required runtime architectures and identifies the expected version and Git release commit

#### Scenario: Incomplete image manifest

- **WHEN** registry inspection finds a missing required runtime architecture or mismatched provenance
- **THEN** the command reports verification failure without publishing Git release metadata or advancing latest

#### Scenario: Native runtime dependency

- **WHEN** a runtime dependency with platform-specific native bindings is added
- **THEN** the dependency check fails before an image is built, rather than copying one platform's modules into another's image

### Requirement: Version-tag overwrite protection
The release workflow SHALL reject target versions already present in local or remote Git tags or registry version tags. Authentication and network errors SHALL not be treated as absence. Only recovery of a matching pending release SHALL reuse an existing artifact after verifying its identity; it SHALL never overwrite an existing version tag.

#### Scenario: Existing version
- **WHEN** a new release's target Git tag or registry version tag already exists
- **THEN** the command reports a conflict without replacing the tag or preparing that release

#### Scenario: Registry availability is unknown
- **WHEN** a version existence check fails because of authentication or network errors
- **THEN** the release stops with that error rather than proceeding as if the version were available

### Requirement: Latest promotion
Every successful release SHALL publish zhihanl43/zkoyomi:latest as the same verified multi-platform digest as its version tag, without rebuilding. Latest SHALL advance only after version verification and Git publication, and only while the release commit matches origin/main. No dev tag SHALL be produced.

#### Scenario: Successful latest promotion
- **WHEN** the versioned image and Git release are verified and the release commit still matches origin/main
- **THEN** latest is promoted to the versioned image digest and both registry references are verified to match

#### Scenario: Stale pending release
- **WHEN** an older pending release is resumed after origin/main has advanced
- **THEN** the workflow reports the conflict without promoting that older image to latest

### Requirement: Verified completion and partial failure
The release command SHALL return success only after verifying the versioned image, remote Git commit/tag, and matching latest digest. Success SHALL identify the version, Git tag, digest, and platforms. Failures SHALL report completed and pending phases without claiming release completion or automatically deleting, reverting, or force-updating published artifacts.

#### Scenario: Fully completed release
- **WHEN** all release outputs are verified
- **THEN** the command reports success with their version, tag, digest, and platform details

#### Scenario: Latest fails after Git publication
- **WHEN** version and Git publication succeed but latest promotion or verification fails
- **THEN** the command reports an incomplete release with latest pending and preserves the published version and Git tag

### Requirement: Same-version recovery
The project SHALL provide `just release-resume <version>` for a recorded pending release. Recovery SHALL verify expected source, metadata, tags, and registry artifacts before continuing incomplete phases. It SHALL retain the original version/date, avoid duplicate commits and bumps, preserve unrelated edits, and stop on mismatches rather than guessing or rebuilding a verified published version.

#### Scenario: Resume after Git push failure
- **WHEN** a matching pending release has a verified version image but incomplete Git publication
- **THEN** recovery verifies the existing image and finishes Git publication and latest promotion without bumping, committing, or building again

#### Scenario: Remote action completed before state recording
- **WHEN** an interrupted operation published an expected artifact before recording its completed phase
- **THEN** recovery verifies that artifact and continues without replacing it or duplicating the operation

#### Scenario: Unexpected recovery edits
- **WHEN** pending release recovery finds unrelated worktree edits or mismatched source or artifacts
- **THEN** it reports the mismatch and leaves those edits and published resources unchanged

### Requirement: Credential-safe operations
Registry authentication SHALL use Docker credential handling through the documented Just workflow. Tokens and passwords SHALL not be stored in repository or recovery files, exposed in command arguments or logs, or passed into image builds. Missing authentication SHALL produce an explicit failure rather than a success-shaped fallback.

#### Scenario: Unauthenticated publication
- **WHEN** required registry authentication is unavailable
- **THEN** the command reports the authentication requirement without logging credentials or pretending publication succeeded
