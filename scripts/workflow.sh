#!/usr/bin/env bash
set -Eeuo pipefail

failure_context() {
	if [ "${archive_completed:-false}" = true ]; then
		printf 'OpenSpec archive completed; changelog update is pending. Retry just archive %s.\n' "$name" >&2
	elif [ -n "${state:-}" ] && [ -f "$state/phase" ]; then
		printf 'Release incomplete: %s. Use just release-resume with the recorded version.\n' "$(< "$state/phase")" >&2
	else
		printf '%s\n' 'Workflow did not complete; inspect any pending Git-local workflow state before retrying.' >&2
	fi
}
fail() { printf '%s\n' "$*" >&2; failure_context; exit 1; }
root=$(git rev-parse --show-toplevel)
cd "$root"
workflow_dir="$(git rev-parse --absolute-git-dir)/zkoyomi-workflow"
mkdir -p "$workflow_dir"
lock="$workflow_dir/lock"
mkdir "$lock" 2>/dev/null || fail "Workflow lock exists at $lock. Check its owner before removing a stale lock."
printf '%s\n' "$$" > "$lock/owner"
cleanup() { rm -f "$lock/owner"; rmdir "$lock"; }
trap cleanup EXIT
trap failure_context ERR

meta() {
	docker run --rm -i \
		--user "$UID:$(id -g)" \
		--mount "type=bind,source=$root,target=/workspace" \
		--mount "type=bind,source=$workflow_dir,target=/workflow" \
		--workdir /workspace node:22-bookworm-slim \
		node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/workflow.ts "$@"
}

repository='zhihanl43/zkoyomi'
state="$workflow_dir/release"
record() { meta record /workflow/release "$1" "$2"; }

clean_tree() {
	status=$(git status --porcelain --untracked-files=all)
	[ -z "$status" ] || fail 'A clean worktree is required.'
}

fetch_main() {
	git fetch origin refs/heads/main:refs/remotes/origin/main
}

release_tools() {
	[ "$(git branch --show-current)" = main ] || fail 'Release requires main.'
	git var GIT_AUTHOR_IDENT >/dev/null
	git remote get-url origin >/dev/null
	command -v just >/dev/null
	docker buildx version >/dev/null
	builder=$(docker buildx inspect --bootstrap)
	printf '%s\n' "$builder" | grep -Eq 'linux/amd64([*,[:space:]]|$)' || fail 'Builder lacks linux/amd64.'
	printf '%s\n' "$builder" | grep -Eq 'linux/arm64(/v8)?([*,[:space:]]|$)' || fail 'Builder lacks linux/arm64.'
	config="${DOCKER_CONFIG:-$HOME/.docker}/config.json"
	[ -f "$config" ] || fail 'Docker credentials missing; run just registry-login.'
	auth_source=$(meta auth-source < "$config")
	case "$auth_source" in
		inline) ;;
		helper:*)
			helper="docker-credential-${auth_source#helper:}"
			command -v "$helper" >/dev/null || fail 'Docker credential helper unavailable.'
			printf 'https://index.docker.io/v1/\n' | "$helper" get | meta auth-check
			;;
		*) fail 'Invalid Docker credential source' ;;
	esac
}

# Return 3 only for an explicit missing manifest, not auth/network failures.
registry_manifest() {
	local reference="$1" output="$2"
	if docker buildx imagetools inspect "$reference" --format '{{json .Manifest}}' \
		> "$output" 2> "$workflow_dir/registry-error"; then
		return 0
	fi
	if grep -Fq "$reference: not found" "$workflow_dir/registry-error" ||
		grep -Eq 'manifest unknown|MANIFEST_UNKNOWN' "$workflow_dir/registry-error"; then
		return 3
	fi
	cat "$workflow_dir/registry-error" >&2
	fail 'Registry inspection failed; availability is unknown.'
}

check_new_tags() {
	local_tags=$(git tag --list "v$version")
	[ -z "$local_tags" ] || fail "Local tag v$version already exists."
	remote_tags=$(git ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")
	[ -z "$remote_tags" ] ||
		fail "Remote tag v$version already exists."
	if registry_manifest "$repository:$version" "$workflow_dir/manifest.json"; then
		fail "Registry version $version already exists; it will not be overwritten."
	else
		[ "$?" -eq 3 ] || fail 'Cannot establish registry version absence.'
	fi
}

scoped_changes() {
	untracked=$(git ls-files --others --exclude-standard)
	[ -z "$untracked" ] || fail 'Recovery has unrelated untracked files.'
	paths=$(git diff --name-only "$base")
	while IFS= read -r path; do
		case "$path" in
			''|package.json|package-lock.json|CHANGELOG.md) ;;
			*) fail "Recovery has unrelated changes: $path" ;;
		esac
	done <<< "$paths"
}

prepare_commit() {
	head=$(git rev-parse HEAD)
	scoped_changes
	if [ "$head" = "$base" ]; then
		[ -z "$commit" ] || fail 'Recorded release commit is no longer HEAD.'
		[ "$(git rev-parse origin/main)" = "$base" ] || fail 'origin/main changed before preparation.'
		if [ ! -f "$state/prepared" ]; then
			clean_tree
			meta release-prepare "$bump" "$date" /workflow/release
		fi
		meta release-apply /workflow/release
		git add -- package.json package-lock.json CHANGELOG.md
		git commit -m "Release v$version" \
			-m 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>'
		head=$(git rev-parse HEAD)
	fi
	[ "$(git rev-parse "$head^")" = "$base" ] || fail 'Release source parent does not match recorded base.'
	[ "$(git log -1 --format=%s)" = "Release v$version" ] || fail 'Unexpected release commit.'
	[ -z "$commit" ] || [ "$commit" = "$head" ] || fail 'Release commit changed.'
	meta release-verify /workflow/release
	committed_paths=$(git diff --name-only "$base" "$head")
	[ "$committed_paths" = "$(printf 'CHANGELOG.md\npackage-lock.json\npackage.json')" ] ||
		fail 'Release commit contains unexpected files.'
	clean_tree
	commit="$head"
	record commit "$commit"
	local_tags=$(git tag --list "v$version")
	if [ -z "$local_tags" ]; then
		git tag -a "v$version" -m "Release v$version" "$commit"
	fi
	[ "$(git cat-file -t "refs/tags/v$version")" = tag ] || fail 'Release tag must be annotated.'
	[ "$(git rev-parse "v$version^{}")" = "$commit" ] || fail 'Release tag points to another commit.'
	current_tag=$(git rev-parse "refs/tags/v$version")
	[ -z "$tag_object" ] || [ "$tag_object" = "$current_tag" ] || fail 'Release tag object changed.'
	tag_object="$current_tag"
	record tag-object "$tag_object"
	record phase 'local commit/tag complete; version image pending'
}

verify_version() {
	registry_manifest "$repository:$version" "$workflow_dir/manifest.json"
	values=$(meta manifest /workflow/manifest.json)
	read -r verified_digest amd64 arm64 <<< "$values"
	[ -z "$digest" ] || [ "$digest" = "$verified_digest" ] || fail 'Published version digest changed.'
	docker buildx imagetools inspect "$repository@$amd64" --format '{{json .Image}}' > "$workflow_dir/amd64.json"
	meta image /workflow/amd64.json amd64 "$version" "$commit"
	docker buildx imagetools inspect "$repository@$arm64" --format '{{json .Image}}' > "$workflow_dir/arm64.json"
	meta image /workflow/arm64.json arm64 "$version" "$commit"
	digest="$verified_digest"
	record digest "$digest"
}

publish_git() {
	fetch_main
	remote_head=$(git rev-parse origin/main)
	remote_tags=$(git ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")
	if [ -n "$remote_tags" ]; then
		expected_tags=$(printf '%s\trefs/tags/v%s\n%s\trefs/tags/v%s^{}' "$tag_object" "$version" "$commit" "$version")
		[ "$remote_tags" = "$expected_tags" ] || fail 'Remote release tag conflicts with pending release.'
		[ "$remote_head" = "$commit" ] || fail 'Remote main advanced; pending release is stale.'
	else
		[ "$remote_head" = "$base" ] || fail 'Remote main changed before release push.'
		git push --atomic origin "$commit:refs/heads/main" "refs/tags/v$version:refs/tags/v$version"
	fi
	fetch_main
	[ "$(git rev-parse origin/main)" = "$commit" ] || fail 'Remote release commit verification failed.'
	remote_tags=$(git ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")
	expected_tags=$(printf '%s\trefs/tags/v%s\n%s\trefs/tags/v%s^{}' "$tag_object" "$version" "$commit" "$version")
	[ "$remote_tags" = "$expected_tags" ] || fail 'Remote release tag verification failed.'
	record phase 'Git release verified; latest pending'
}

complete_release() {
	prepare_commit
	if registry_manifest "$repository:$version" "$workflow_dir/manifest.json"; then
		: # Recovery verifies a pre-existing image before reusing it.
	else
		[ "$?" -eq 3 ] || fail 'Cannot establish registry version absence.'
		[ -z "$digest" ] || fail 'Previously verified version image is missing; refusing to rebuild.'
		docker buildx build --platform linux/amd64,linux/arm64 \
			--label "org.opencontainers.image.version=$version" \
			--label "org.opencontainers.image.revision=$commit" \
			--tag "$repository:$version" --push .
	fi
	verify_version
	record phase 'version image verified; Git publication pending'
	publish_git
	fetch_main
	[ "$(git rev-parse origin/main)" = "$commit" ] || fail 'Remote main changed; latest will not advance.'
	docker buildx imagetools create --tag "$repository:latest" "$repository@$digest"
	verify_version
	record phase 'Git release verified; latest verification pending'
	registry_manifest "$repository:latest" "$workflow_dir/latest.json"
	values=$(meta manifest /workflow/latest.json)
	read -r latest_digest _ _ <<< "$values"
	[ "$latest_digest" = "$digest" ] || fail 'Latest and version digests differ.'
	record phase 'all release outputs verified'
	for field in base version previous bump date commit tag-object digest phase prepared \
		original-0 original-1 original-2 expected-0 expected-1 expected-2; do
		rm -f "$state/$field"
	done
	rmdir "$state"
	printf 'Released %s (v%s)\nImage: %s@%s\nPlatforms: linux/amd64,linux/arm64\nLatest matches version digest.\n' \
		"$version" "$version" "$repository" "$digest"
}

case "${1:-}" in
	changelog-init)
		meta changelog-init
		printf '%s\n' 'Initialized Unreleased history from existing archives.'
		;;
	archive)
		name="${2:?Change name required}"
		skip="${3:-false}"
		archive_completed=false
		action=$(meta archive-plan "$name" "$skip" /workflow/archive.json)
		case "$action" in
			run)
				options=(archive "$name" --yes)
				if [ "$skip" = true ]; then options+=(--skip-specs); fi
				openspec "${options[@]}"
				archive_completed=true
				meta archive-finish /workflow/archive.json
				;;
			finish)
				archive_completed=true
				meta archive-finish /workflow/archive.json
				;;
			done) ;;
			*) fail 'Invalid archive action' ;;
		esac
		printf 'Archive and changelog complete: %s\n' "$name"
		;;
	release)
		bump="${2:?Release bump required}"
		case "$bump" in patch|minor|major) ;; *) fail 'Release bump must be patch, minor, or major.' ;; esac
		[ ! -e "$state" ] || fail 'A release is pending; use just release-resume <version>.'
		[ ! -e "$workflow_dir/archive.json" ] || fail 'Finish the pending archive first.'
		clean_tree
		release_tools
		fetch_main
		base=$(git rev-parse HEAD)
		[ "$base" = "$(git rev-parse origin/main)" ] || fail 'main must equal origin/main.'
		date=$(date -u +%F)
		values=$(meta release-plan "$bump" "$date")
		read -r previous version <<< "$values"
		check_new_tags
		just validate
		clean_tree
		[ "$(git rev-parse HEAD)" = "$base" ] || fail 'Source changed during validation.'
		fetch_main
		[ "$(git rev-parse origin/main)" = "$base" ] || fail 'Remote main changed during validation.'
		check_new_tags
		mkdir "$state"
		record base "$base"
		record previous "$previous"
		record version "$version"
		record bump "$bump"
		record date "$date"
		record commit ''
		record tag-object ''
		record digest ''
		record phase 'validation complete; metadata preparation pending'
		commit='' tag_object='' digest=''
		complete_release
		;;
	release-resume)
		requested="${2:?Pending version required}"
		[ -d "$state" ] || fail 'No pending release to resume.'
		for field in base previous version bump date commit tag-object digest phase; do
			[ -f "$state/$field" ] || fail "Incomplete recovery record ($field); inspect Git-local state before proceeding."
		done
		base=$(< "$state/base") version=$(< "$state/version") bump=$(< "$state/bump")
		date=$(< "$state/date") commit=$(< "$state/commit") tag_object=$(< "$state/tag-object")
		digest=$(< "$state/digest")
		[ "$requested" = "$version" ] || fail "Pending release is $version, not $requested."
		[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || fail 'Invalid pending version.'
		[[ "$base" =~ ^[a-f0-9]{40,64}$ ]] || fail 'Invalid pending base commit.'
		[[ -z "$commit" || "$commit" =~ ^[a-f0-9]{40,64}$ ]] || fail 'Invalid pending release commit.'
		[[ -z "$digest" || "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || fail 'Invalid pending digest.'
		scoped_changes
		release_tools
		fetch_main
		printf 'Resuming %s: %s\n' "$version" "$( < "$state/phase")"
		complete_release
		;;
	*) fail 'Expected changelog-init, archive, release, or release-resume' ;;
esac
