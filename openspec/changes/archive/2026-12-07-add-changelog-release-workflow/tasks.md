# Tasks

## 1. Shared metadata and changelog foundation

- [x] 1.1 Add minimal shared containerized helpers for stable SemVer validation/bumping and synchronized package/lockfile updates; verify focused tests cover patch/minor/major results and rejection of mismatched or invalid metadata without partial output.
- [x] 1.2 Implement proposal-note extraction, archive identity markers, Unreleased insertion, and dated release finalization with atomic persistence; verify focused fixture tests preserve breaking-change notes, reject malformed input, and prevent duplicates across released and Unreleased sections.
- [x] 1.3 Initialize CHANGELOG.md from existing archived proposals without changing version 0.0.1 or inventing historical releases; verify each existing archive appears once with a working relative proposal link and document the note format in README.

## 2. Archive workflow

- [x] 2.1 Add `just archive <change-name>` and its small orchestration helper, preserving CLI validation/spec synchronization and explicit skip-specs support; verify isolated command tests exercise successful archive and preflight rejection without remote Git or Docker publication.
- [x] 2.2 Add archive recovery records, shared local locking, and retry behavior after completed archive/pending note writes; verify injected CLI/write failures produce non-success results and retries finish only pending notes without duplicating or overwriting history.
- [x] 2.3 Update README and OpenSpec archive guidance to use the Just wrapper, require reviewable What Changes notes, and explain the direct-CLI limitation; verify every documented recipe exists and guidance preserves normal archive validation.

## 3. Release preparation and Git metadata

- [x] 3.1 Add `just release <bump>` preflight for clean/up-to-date main, Git identity, tools/platform support, available authentication, pending state, and local/remote target-tag conflicts; verify focused failure cases leave metadata and remote resources unchanged and registry errors are not mistaken for tag absence.
- [x] 3.2 Run existing `just validate` before release mutation and add recorded version/date preparation; verify a failing validation fixture creates no release files, commits, tags, or images, and a successful preparation uses one consistent version/date.
- [x] 3.3 Implement the scoped metadata commit, Copilot co-author trailer, annotated tag, and non-force atomic commit/tag push after version-image verification; verify a release fixture publishes only the expected metadata and Git references while Git rejection leaves latest unchanged.
- [x] 3.4 Document release prerequisites, bump examples, commit/push behavior, and the first release's version semantics in README; verify examples match the implemented recipe inputs and do not imply an existing published 0.0.1 release.

## 4. Multi-platform images and latest

- [x] 4.1 Add the local production Buildx path using the existing Dockerfile, both required Linux architectures, version/revision labels, version-tag conflict checks, and recorded registry digest/platform/provenance inspection; verify workflow fixtures reject missing architectures and mismatched provenance rather than publishing Git metadata.
- [x] 4.2 Promote latest from the verified version digest only after Git publication and a fresh origin/main check, then verify matching registry digests; verify happy-path and failed/stale-promotion cases produce the required outputs without rebuilding or creating a dev tag.
- [x] 4.3 Add the documented Just registry-login recipe and credential-safe handling; verify credentials are not passed in arguments, persisted in workflow files, logged, or included in build inputs, and missing authentication is reported explicitly.
- [x] 4.4 Update README with image names, architecture support, builder setup, latest timing, and single-publisher/version-protection limits; verify local `prod-build`/`prod-up` recipes remain behaviorally unchanged and no CI or extra publication channels are introduced.

## 5. Partial-release recovery

- [x] 5.1 Persist non-secret phase records in Git-local metadata before release mutation, and report completed/pending stages on failure; verify fixtures cover interrupted metadata preparation and externally completed operations whose phase record was not saved.
- [x] 5.2 Add `just release-resume <version>` with scoped-worktree, commit/tag, remote-ref, digest, platform, and provenance checks; verify Git-push and latest failures resume the same release without another bump, duplicate commit, verified-image rebuild, or version-tag overwrite.
- [x] 5.3 Reject mismatched pending versions, unrelated edits, stale remote source, and unsafe lock recovery without destructive cleanup; verify conflict fixtures preserve local edits and remote artifacts and return explicit errors.
- [x] 5.4 Document phase-specific recovery and ambiguous-state handling through Just commands, including the inability to make Docker Hub and Git publication atomic; verify documented recovery steps match the tested failure results.

## 6. Integrated verification

- [x] 6.1 Run the focused archive/release workflow tests together through Just, using isolated fixtures and fake external publication commands; verify the happy path produces matching metadata, annotated-tag source, two runtime platforms, and equal version/latest digests without contacting a real registry.
- [x] 6.2 Run `just validate` and `just prod-build`, and strictly validate this OpenSpec change; verify existing application checks/tests and local production builds remain successful and all planning artifacts pass strict validation.
- [x] 6.3 Record exact validation results and remaining live-publication limits in this task file; verify no real release commit/tag/push or Docker Hub publication was performed as part of implementation verification.

## Verification results

- `just test tests/unit/workflow-metadata.test.ts tests/unit/workflow.test.ts`: 14 focused tests passed. Git operations use temporary repositories and local bare remotes; Docker/OpenSpec publication is mocked.
- `just validate`: 0 type errors/warnings, 136 unit/integration tests across 23 files passed, lint/format checks passed, and all 20 browser tests passed.
- `just prod-build`: existing local production Docker image built successfully; the production Dockerfile and Compose startup behavior remain unchanged.
- `openspec validate add-changelog-release-workflow --strict` and `git diff --check`: passed.
- Documented Just archive, login, builder, release, and recovery recipes were inspected with `just --dry-run`; real registry login, builder selection, release commits/tags, remote pushes, and Docker Hub publication were not performed. Package version remains 0.0.1 and the real repository has no release tags.
- Live Docker Hub authentication/write permissions and actual multi-platform registry publication remain unverified. Tests verify required runtime platform manifests, release labels, and matching version/latest digests using registry fixtures, not a real published release.
- The initial fixture run exposed missing Git in the slim development container. Added a Git-enabled development Dockerfile and cached `--build` recipe usage so isolated tests exercise real Git without depending on a stale local app image. No application dependency was added.
- Test dependency services were stopped with `just dev-down`; named volumes were preserved.

## Workflow follow-up

- After implementation review, archive this change through `just archive add-changelog-release-workflow`; verify synchronized main specs and exactly one entry for this change in Unreleased.
- Have the operator commit implementation/archive work and configure registry credentials before explicitly requesting a real release.
- On an explicitly authorized release, verify the remote Git commit/tag, both runtime architectures, and identical version/latest registry digests; mark any live publication not performed as unverified rather than successful.
