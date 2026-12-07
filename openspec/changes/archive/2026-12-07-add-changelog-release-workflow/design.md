# Design

## Context

See [proposal.md](./proposal.md) for motivation. The repository currently has package version `0.0.1`, no Git tags, no changelog, and no publishing workflow. Just recipes run application tooling in Node 22 Docker containers; production Compose builds the existing Dockerfile without publishing.

The user selected local Buildx publication, `patch|minor|major` version selection, automatic release-metadata commits and Git pushes, and both Linux AMD64 and ARM64 images. Each release must publish an immutable version tag and the moving `latest` tag. There is no `dev` channel.

The installed OpenSpec CLI supports ordinary archive/spec synchronization and lifecycle action inspection, but the repository has no configured lifecycle actions. Configuration operation guidance is advisory; it cannot itself enforce shell execution.

## Goals / Non-Goals

**Goals**

- Make archive-driven notes and releases explicit, repeatable Just operations.
- Publish images from the exact committed release source, with matching package version, changelog, Git tag, and image provenance.
- Make irreversible partial results visible and recoverable without a second version bump.
- Keep host requirements limited to Git, Just, OpenSpec, and Docker with Buildx; run JSON/Markdown helpers and application checks in containers.

**Non-Goals**

- CI, GitHub Release pages, `dev`, prereleases, floating major/minor tags, or automatic releases on archive.
- Automatically committing application work or unrelated files.
- Changing application behavior, runtime secret handling, or local development/production startup.
- Claiming atomicity across Git and Docker Hub, or guaranteeing reproducible bytes from currently floating base-image/dependency inputs.

## Decisions

### 1. Use an explicit archive wrapper, not a purported configuration hook

`just archive <change-name>` is the supported project entry point. OpenSpec archive guidance must direct agents to this recipe, including when the user invokes `/openspec archive`. The recipe delegates actual archive/spec merging to the OpenSpec CLI, retaining validation and supporting the existing skip-specs option explicitly.

Before archiving, validate the change name, changelog structure, and a nonempty `## What Changes` proposal section. Extract the reviewed proposal bullets rather than inventing summaries or depending on a remote summarization service. Preserve breaking-change wording and nested notes. Record recovery information before invoking the CLI. After successful archiving, add the notes and a relative link to the actual archived proposal under Unreleased.

If the CLI fails, do not report success or append notes for an unarchived change. If archive succeeds but changelog writing fails, report that precise partial state and allow the same archive recipe to finish the pending note update without archiving again. Use atomic changelog replacement and a stable archive-directory identity marker to avoid duplicate entries, even after notes move into a release section. Reject ambiguous recovery rather than guessing an archive path.

Archive operations neither commit nor push Git changes and never publish an image. They can run with the implementation's existing dirty worktree, but must not overwrite unrelated edits.

**Alternative:** Advisory archive guidance asking the agent to edit notes separately would be simpler but would not provide deterministic exactly-once behavior. Lifecycle integration is unnecessary for the selected explicit Just workflow. Direct CLI archiving outside this workflow cannot be intercepted and is documented as unsupported.

### 2. Keep one version source and a simple changelog

Use `package.json` as the SemVer source of truth. Require its version to agree with both the top-level and root-package versions in `package-lock.json`. Support only stable numeric versions and exactly `patch`, `minor`, or `major` inputs:

- `patch`: increment patch.
- `minor`: increment minor and reset patch.
- `major`: increment major and reset minor and patch.

Continue from `0.0.1`; the first patch release is `0.0.2`. Do not claim that `0.0.1` was already published.

Initialize `CHANGELOG.md` with Unreleased notes from the existing archived proposals, deduplicated by archive identity, without fabricating historical release dates. Use per-change headings, proposal bullets, and archive links. Allow contributors to review wording without losing identity markers.

A release requires nonempty Unreleased notes. Move those notes into a dated `## [X.Y.Z] - YYYY-MM-DD` section and retain an empty Unreleased section. Use one recorded UTC release date consistently across preparation and recovery. Reject malformed or duplicate version sections rather than silently repairing them.

**Alternative:** A separate VERSION file or conventional-commit generator would duplicate package metadata or require a new commit convention unrelated to the user's archive-based notes.

### 3. Coordinate host tools through small helpers behind Just

Use small repository-local scripts behind `archive`, `release`, and `release-resume` recipes. Host shell orchestration invokes Git, OpenSpec, and Docker; containerized Node 22 helpers perform structured package/lockfile/changelog operations. Reuse shared metadata parsing rather than duplicating it between workflows. Do not mount the Docker socket into the application container or introduce a host npm requirement.

Keep `prod-build`, `prod-up`, and development recipes intact. The release path builds the same production Dockerfile through Buildx rather than publishing Compose's local image. Supply OCI version and revision labels on the release build without embedding runtime secrets.

Provide registry authentication through a documented Just recipe using Docker's credential handling. Passwords/tokens must not appear in arguments, repository files, helper state, logs, or build inputs.

### 4. Order release side effects so latest moves last

`just release patch|minor|major` performs:

1. Acquire a repository-local workflow lock. Require a clean `main` branch, no unfinished release state, Git author identity, an `origin` remote, and local HEAD equal to freshly fetched `origin/main`. Validate metadata, notes, tools, builder capabilities, and available registry authentication. Reject existing target Git tags and registry version tags; distinguish not-found responses from authentication/network errors.
2. Run `just validate` before mutating release metadata. Validation failures leave release files and remote resources unchanged.
3. Record recovery state, update the three metadata files, and commit only `package.json`, `package-lock.json`, and `CHANGELOG.md`. Include the required Copilot co-author trailer. Create an annotated `vX.Y.Z` tag pointing to that commit.
4. Build from that clean committed worktree with Buildx for `linux/amd64,linux/arm64` and push only `zhihanl43/zkoyomi:X.Y.Z`. Capture and inspect the registry digest, required platform manifests, and version/revision provenance. Additional Buildx attestation descriptors do not substitute for runtime platform manifests.
5. Push the release commit to `origin/main` and the tag together using Git's atomic push. Do not force-push, silently fall back to non-atomic publication, or include unrelated tags.
6. Promote the verified version digest to `zhihanl43/zkoyomi:latest`, without rebuilding. Confirm the release commit still matches `origin/main` before promotion, and verify that latest and the version tag resolve to the same digest afterward.
7. Report the version, Git tag, image digest, and platforms only when all phases are verified. Clear pending state while retaining ordinary Git history.

Publishing latest last prevents a failed Git push from advancing the default image. A latest failure after Git publication is still an incomplete release, not a successful one.

**Alternative:** One Buildx push with both tags is shorter but can advance latest before Git publication succeeds and makes recovery less precise. GitHub Actions was explicitly not selected.

### 5. Persist phases and resume the same release

Store small non-secret pending-operation records in Git-local metadata, excluded from commits and Docker build context. Release state includes the base/release commits, original/target versions, recorded date, expected metadata changes, verified image digest when known, and completed phases. Acquire the same local lock for archive and release operations; report active or stale locks without killing other processes or guessing ownership.

`just release-resume <version>` resumes only a matching pending release. Verify the expected worktree changes or committed source, local tag, remote references, and registry artifacts before continuing. Never stage unrelated changes, rerun a version bump, recreate a completed release commit, overwrite an existing version tag, or promote an older pending release over a newer remote main.

Check external reality as well as recorded phases: a command can finish its remote operation and fail before saving state. A pre-existing artifact can be reused only during matching recovery and after verifying expected commit/version/platforms/digest. If identity cannot be established, stop with explicit operator guidance.

Typical recovery:

| Failure | Persistent result | Resume behavior |
| --- | --- | --- |
| Validation/preflight | No release mutation | Fix the cause and rerun the normal release command |
| Metadata preparation | Pending state; possibly partial local metadata edits | Verify the captured base and scoped edits, finish the same metadata update |
| Commit/tag | Pending state and possibly an existing release commit/tag | Verify and finish missing local Git work without duplicating it |
| Build/version push | Local commit/tag; remote image may or may not exist | Verify registry state; build only if the version is absent |
| Git push | Verified version image; Git publication incomplete or uncertain | Verify references and finish the atomic push without rebuilding |
| Latest promotion/verification | Version image and Git release published | Promote/verify the recorded digest without a bump or rebuild |

Do not automatically delete tags, revert commits, force-update immutable versions, or roll back latest on ambiguous remote errors. When state conflicts with another release or unrelated edits, stop and describe the exact conflict.

## Risks / Trade-offs

- [Git and Docker Hub are separate systems] -> Phased publication, digest verification, explicit failure status, and resumable records; no cross-system atomicity claim.
- [Docker Hub tags are mutable unless separately protected] -> Reject pre-existing versions, recheck before publication, and require a single authorized publisher. Local locks cannot serialize other clones or external writers; document optional registry-side immutability for version tags while excluding latest.
- [Other work reaches main during a release] -> Non-force atomic Git push and a fresh main check before latest promotion; stale recovery cannot advance latest.
- [Proposal bullets can be verbose or technical] -> Require reviewable release notes, preserve breaking-change text, and permit wording edits without removing archive markers.
- [Archive writes can fail after OpenSpec succeeds] -> Preserve recovery metadata and report archive completion separately from changelog completion.
- [Multi-platform builds need emulation/native builder support] -> Validate builder support and document local Docker Desktop/Buildx setup; no single-platform fallback.
- [Build output is not proven byte-reproducible] -> Preserve and reuse the published digest on recovery rather than rebuilding a known version.
- [Publishing needs real credentials] -> Test orchestration with isolated fixtures and fake external commands; do not claim a live publication without credentials and explicit release authorization.

## Migration Plan

1. Add helpers, tests, Just recipes, and initial Unreleased changelog notes. Preserve the current package version.
2. Update README and OpenSpec configuration with archive/release/authentication/recovery recipes and the direct-CLI limitation.
3. Validate the workflow locally without publishing, then archive this change through the new recipe so its own notes are included.
4. An operator commits all implementation/archive work and configures registry credentials before explicitly running the first release.
5. Before publication, ordinary code removal can revert the tooling addition. After publication, retain Git tags and immutable image versions; fix forward with a new release or complete the recorded pending release.
