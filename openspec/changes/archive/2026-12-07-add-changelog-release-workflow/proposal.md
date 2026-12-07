# Proposal

## Why

ZKoyomi has no changelog or repeatable release workflow, and production builds currently remain local and unversioned. Archived changes should contribute release notes, and one Just command should version, tag, and publish a traceable multi-platform production image.

## What Changes

- Add `CHANGELOG.md` with an Unreleased section populated from completed OpenSpec changes.
- Add `just archive <change-name>` to preserve normal OpenSpec archive/spec synchronization and update the changelog exactly once per archived change. Direct archive CLI calls are outside the supported project workflow.
- Add `just release patch|minor|major`, using the existing package version as the source of truth and synchronizing the lockfile.
- Finalize dated release notes, commit only release metadata, create an annotated `vX.Y.Z` Git tag, and push the release commit and tag to `origin`.
- Build production images locally with Docker Buildx for `linux/amd64` and `linux/arm64`, and publish `zhihanl43/zkoyomi:X.Y.Z` plus `zhihanl43/zkoyomi:latest` pointing to the same verified image digest.
- Add explicit preflight checks, immutable-version checks, and resumable partial-failure handling without silently bumping again or overwriting an existing release.
- Document archive, authentication, release, and recovery commands through Just in the README and OpenSpec configuration.
- Keep existing development and local production commands, runtime credentials, and application behavior unchanged. Do not add a `dev` tag, CI publishing, prerelease channels, or GitHub Release pages.

## Capabilities

### New Capabilities

- `change-history`: Changelog creation, archive-driven release notes, and exactly-once entries for completed OpenSpec changes.
- `release-publishing`: SemVer release preparation, Git publication, multi-platform Docker image publication, latest promotion, and partial-release recovery.

### Modified Capabilities

None. Existing calendar and source-management requirements do not change.

## Impact

- Extend the justfile and add small repository-local workflow helpers without requiring host Node.js/npm or additional application dependencies.
- Add a changelog and update README/OpenSpec workflow guidance.
- Synchronize package and lockfile versions during releases; add production image version/revision labels while preserving local Compose behavior.
- Use host Git, Docker with Buildx, Just, and the existing OpenSpec CLI. Registry credentials remain outside repository files and image build arguments.
- Add focused workflow tests using temporary repositories and mocked external commands; actual remote publication requires operator credentials.
