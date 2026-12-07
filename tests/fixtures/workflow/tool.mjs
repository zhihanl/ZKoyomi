#!/usr/bin/env node
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const fixture = join(root, '.git', 'fixture.json');
const data = JSON.parse(readFileSync(fixture, 'utf8'));
const args = process.argv.slice(2);
const tool = basename(process.argv[1]);
const indexDigest = `sha256:${'a'.repeat(64)}`;
const amd64Digest = `sha256:${'b'.repeat(64)}`;
const arm64Digest = `sha256:${'c'.repeat(64)}`;
const save = () => writeFileSync(fixture, JSON.stringify(data));
/** @param {string} message */
const error = (message) => {
	console.error(message);
	process.exit(1);
};
data.calls.push([tool, ...args]);
save();

if (tool === 'just') {
	if (args[0] !== 'validate') error('Unexpected Just operation');
	if (data.validationFailure) error('Fixture validation failed');
} else if (tool === 'openspec') {
	if (data.archiveFailure) error('Fixture OpenSpec validation failed');
	const name = args[1];
	const id = `2026-12-07-${name}`;
	renameSync(
		join(root, 'openspec/changes', name),
		join(root, 'openspec/changes/archive', id)
	);
	if (!args.includes('--skip-specs'))
		writeFileSync(join(root, 'openspec/specs/synced.md'), 'Synced');
} else if (tool === 'docker') {
	if (args[0] === 'run') {
		const nodeIndex = args.indexOf('node');
		const nodeArgs = args.slice(nodeIndex + 1);
		const workflowDir = join(root, '.git/zkoyomi-workflow');
		const mapped = nodeArgs.map((arg) =>
			arg.replace(/^\/workflow(?=\/|$)/, workflowDir)
		);
		if (data.writeFailure) {
			mapped.unshift(
				'--import',
				join(dirname(fileURLToPath(import.meta.url)), 'fail-write.mjs')
			);
		}
		const result = spawnSync(process.execPath, mapped, {
			stdio: 'inherit',
			cwd: root
		});
		if (result.error) throw result.error;
		process.exit(result.status ?? 1);
	}
	if (args[0] !== 'buildx') error('Unexpected Docker operation');
	if (args[1] === 'version') {
		console.log('buildx fixture');
	} else if (args[1] === 'inspect') {
		console.log(
			`Platforms: ${data.builderPlatforms ?? 'linux/amd64, linux/arm64/v8'}`
		);
	} else if (args[1] === 'build') {
		data.image = {
			version: args[args.indexOf('--tag') + 1].split(':')[1],
			commit: args
				.find((arg) => arg.startsWith('org.opencontainers.image.revision='))
				?.split('=')[1],
			labelVersion: args
				.find((arg) => arg.startsWith('org.opencontainers.image.version='))
				?.split('=')[1],
			platforms: args[args.indexOf('--platform') + 1].split(',')
		};
		save();
		if (data.buildFailureAfterPush)
			error('Fixture interrupted after version push');
	} else if (args[1] === 'imagetools' && args[2] === 'create') {
		if (data.latestFailure) error('Fixture latest push failed');
		data.latest = true;
		data.latestDigest = args[args.length - 1].split('@')[1];
		save();
	} else if (args[1] === 'imagetools' && args[2] === 'inspect') {
		const reference = args[3];
		if (data.registryFailure) error('Fixture registry unauthorized');
		if (!data.image || (reference.endsWith(':latest') && !data.latest)) {
			error(`${reference}: not found`);
		}
		const format = args[args.indexOf('--format') + 1];
		if (format.includes('.Manifest')) {
			const manifests = [
				{
					digest: amd64Digest,
					platform: { os: 'linux', architecture: 'amd64' }
				},
				{
					digest: arm64Digest,
					platform: { os: 'linux', architecture: 'arm64', variant: 'v8' }
				},
				{
					digest: `sha256:${'d'.repeat(64)}`,
					platform: { os: 'unknown', architecture: 'unknown' }
				}
			];
			if (data.missingArm64 || !data.image.platforms.includes('linux/arm64'))
				manifests.splice(1, 1);
			if (!data.image.platforms.includes('linux/amd64')) manifests.splice(0, 1);
			console.log(
				JSON.stringify({
					digest: reference.endsWith(':latest')
						? data.latestDigest
						: indexDigest,
					manifests
				})
			);
		} else if (format.includes('.Image')) {
			console.log(
				JSON.stringify({
					os: 'linux',
					architecture: reference.includes(amd64Digest) ? 'amd64' : 'arm64',
					config: {
						Labels: {
							'org.opencontainers.image.version': data.image.labelVersion,
							'org.opencontainers.image.revision': data.wrongProvenance
								? 'wrong'
								: data.image.commit
						}
					}
				})
			);
		} else error('Unexpected inspection format');
	} else error('Unexpected Buildx operation');
} else error('Unexpected fixture tool');
