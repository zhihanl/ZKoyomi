## MODIFIED Requirements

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
