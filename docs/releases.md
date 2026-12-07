# Changelog, archiving, and releases

[Back to README](../README.md)

## Changelog and archiving

[CHANGELOG.md](../CHANGELOG.md) keeps pending release notes under **Unreleased**.
Each entry contains the reviewed bullets from an OpenSpec proposal's
`## What Changes` section and a link to that archived proposal. Preserve its
`openspec-archive` identity comment when editing wording; it prevents duplicate
entries, including after release. Initial notes describe existing archived work,
not previously published versions.

Archive through Just, including when using `/openspec archive` with an agent:

```sh
just archive <change-name>
just archive <change-name> true # Explicitly skip spec synchronization.
```

The default preserves OpenSpec validation and spec synchronization. Archiving
updates Unreleased but does not commit, push, or publish an image. Direct
`openspec archive` calls bypass this wrapper and are outside the supported
project workflow. `just changelog-init` initializes history once for repositories
without a changelog; it refuses to replace an existing file.

If OpenSpec completes but changelog persistence fails, rerun the same command
to finish the pending note update without archiving again. Pending information
is kept in Git-local `zkoyomi-workflow` metadata, not committed or built into
images. If the changelog or source/specs changed during a pending operation,
the wrapper stops rather than overwriting edits; inspect and reconcile those
changes first.

## Releases

Requires host Git, Just, Docker with Buildx, a clean `main` branch equal to
`origin/main`, a configured Git author, nonempty Unreleased notes, and Docker Hub
credentials with push access to `zhihanl43/zkoyomi`. Commit implementation and
archive changes before releasing. No host Node.js/npm is required.

Authenticate through Docker's interactive credential handling, never through
tokens in command arguments, repository files, or build arguments:

```sh
just registry-login
```

The selected builder must support `linux/amd64` and `linux/arm64`. Docker Desktop
normally provides emulation; native builders are also supported. If a suitable
builder is not already selected, create and select a container-backed builder
once:

```sh
just release-builder
```

An existing builder with that name causes an explicit error; do not recreate or
remove builders in use by other work. The release command bootstraps and checks
the selected builder. Authentication configuration is checked before preparation,
but registry write permission can only be confirmed when pushing.

Release with one command:

```sh
just release patch
just release minor
just release major
```

The existing `package.json` version is authoritative and must match both
lockfile version locations. Starting from `0.0.1`, a patch release is `0.0.2`,
a minor release is `0.1.0`, and a major release is `1.0.0`; this does not claim
that `0.0.1` was already published.

The command runs `just validate`, finalizes Unreleased notes into a UTC-dated
version section, commits only the two package files and changelog, and creates
an annotated `vX.Y.Z` Git tag. It builds the existing production Dockerfile
locally for both architectures and publishes `zhihanl43/zkoyomi:X.Y.Z` with
version/revision labels. After verifying the registry digest, runtime platforms,
and provenance, it atomically pushes the release commit and tag to `origin`.
Only then does it promote `zhihanl43/zkoyomi:latest` to that same verified digest,
without rebuilding.

There is no `dev` tag, CI publishing, or GitHub Release page. Local
`just prod-build` and `just prod-up` still build/run locally without publishing.
Existing Git/image version tags are rejected rather than overwritten. Use one
authorized publisher: local locks cannot serialize separate clones or external
registry writers. Registry-side immutability for version tags can provide extra
protection, but must exclude the moving `latest` tag.

### Release recovery

Git and Docker Hub cannot be updated in one transaction. A failure is reported
as incomplete, with its last verified stage; do not blindly request another bump.
Pending state, original/expected metadata, and the verified digest are kept under
Git-local `zkoyomi-workflow/release`. No credentials are stored there.

```sh
just release-resume <pending-version>
```

- Preflight/validation failure: no release was prepared; fix the cause and rerun
  `just release <bump>`.
- Partial metadata preparation: recovery accepts only original or expected
  release-file content and finishes the same version/date.
- Version build/push failure: recovery inspects registry reality before deciding
  whether a build is needed. An existing version must match the recorded release
  source/platforms; a verified published digest is reused, never rebuilt.
- Git push failure: the version image may already exist; recovery finishes the
  atomic Git push without another commit or build.
- Latest failure: version and Git publication remain intact; recovery promotes
  and verifies the same digest.

Recovery refuses unrelated edits, mismatched tags/images, or a main branch that
advanced beyond the pending release. Inspect conflicting or incomplete state
before retrying; do not delete published tags, force-push, or manually overwrite
immutable versions. A workflow lock is never automatically stolen: inspect its
recorded owner and confirm no process is active before removing a stale lock.

The workflow tests use temporary Git repositories and local bare remotes, with
Docker/OpenSpec publication mocked. They do not log in, push to the real Git
remote, publish a real Docker Hub image, or prove live registry permissions.
