import { execFileSync, spawnSync } from 'node:child_process';
import {
	copyFileSync,
	mkdtempSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
	rmSync,
	existsSync,
	chmodSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = resolve('scripts/workflow.sh');
const fixtureTool = resolve('tests/fixtures/workflow/tool.mjs');
const temporary: string[] = [];
afterEach(() => {
	for (const path of temporary.splice(0))
		rmSync(path, { recursive: true, force: true });
});

type Faults = {
	calls: string[][];
	image?: {
		version: string;
		commit: string;
		labelVersion?: string;
		platforms?: string[];
	};
	latest?: boolean;
	latestDigest?: string;
	validationFailure?: boolean;
	archiveFailure?: boolean;
	writeFailure?: string;
	builderPlatforms?: string;
	registryFailure?: boolean;
	latestFailure?: boolean;
	buildFailureAfterPush?: boolean;
	missingArm64?: boolean;
	wrongProvenance?: boolean;
};

function fixture() {
	const directory = mkdtempSync(join(tmpdir(), 'zkoyomi-workflow-'));
	temporary.push(directory);
	const root = join(directory, 'repo');
	const remote = join(directory, 'remote.git');
	const bin = join(directory, 'bin');
	mkdirSync(root);
	mkdirSync(bin);
	const env = {
		...process.env,
		PATH: `${bin}:${process.env.PATH}`,
		DOCKER_CONFIG: join(root, '.git/docker'),
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_SYSTEM: '/dev/null',
		GIT_AUTHOR_NAME: 'Workflow Test',
		GIT_AUTHOR_EMAIL: 'test@example.invalid',
		GIT_COMMITTER_NAME: 'Workflow Test',
		GIT_COMMITTER_EMAIL: 'test@example.invalid'
	};
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: root,
			env,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	git('init', '--initial-branch=main');
	git('init', '--bare', '--initial-branch=main', remote);
	mkdirSync(join(root, 'scripts'));
	copyFileSync(
		resolve('scripts/workflow.ts'),
		join(root, 'scripts/workflow.ts')
	);
	writeFileSync(
		join(root, 'package.json'),
		'{"name":"fixture","version":"0.0.1","type":"module"}\n'
	);
	writeFileSync(
		join(root, 'package-lock.json'),
		'{"version":"0.0.1","packages":{"":{"version":"0.0.1"}}}\n'
	);
	writeFileSync(
		join(root, 'CHANGELOG.md'),
		'# Changelog\n\n## [Unreleased]\n\n- Add a tested workflow.\n'
	);
	writeFileSync(join(root, 'Dockerfile'), 'FROM scratch\n');
	mkdirSync(join(root, 'openspec/changes/archive'), { recursive: true });
	mkdirSync(join(root, 'openspec/specs'), { recursive: true });
	writeFileSync(
		join(root, 'openspec/specs/base.md'),
		'Existing specification\n'
	);
	git('add', '.');
	git('commit', '-m', 'Initial fixture');
	git('remote', 'add', 'origin', remote);
	git('push', 'origin', 'main');
	mkdirSync(env.DOCKER_CONFIG);
	writeFileSync(
		join(env.DOCKER_CONFIG, 'config.json'),
		JSON.stringify({
			auths: {
				'https://index.docker.io/v1/': {
					auth: Buffer.from('fixture:fixture-token').toString('base64')
				}
			}
		})
	);
	const stateFile = join(root, '.git/fixture.json');
	writeFileSync(stateFile, JSON.stringify({ calls: [] }));
	for (const tool of ['docker', 'openspec', 'just']) {
		const path = join(bin, tool);
		// A shim preserves the tool name while the shared fixture remains importable.
		writeFileSync(
			path,
			`#!/usr/bin/env node\nimport ${JSON.stringify(fixtureTool)};\n`
		);
		chmodSync(path, 0o755);
	}
	const faults = (updates: Partial<Faults>) => {
		writeFileSync(
			stateFile,
			JSON.stringify({
				...JSON.parse(readFileSync(stateFile, 'utf8')),
				...updates
			})
		);
	};
	const data = () => JSON.parse(readFileSync(stateFile, 'utf8')) as Faults;
	const run = (...args: string[]) =>
		spawnSync('bash', [script, ...args], { cwd: root, env, encoding: 'utf8' });
	const read = (path: string) => readFileSync(join(root, path), 'utf8');
	return { root, remote, git, faults, data, run, read };
}

// Each step spawns git and tool shims, so these suites run far longer than ordinary unit tests.
describe('archive workflow', { timeout: 30_000 }, () => {
	it('archives with synchronization or explicit skip, and retries without duplicate notes', () => {
		for (const skip of ['false', 'true']) {
			const f = fixture();
			mkdirSync(join(f.root, 'openspec/changes/test-change'));
			writeFileSync(
				join(f.root, 'openspec/changes/test-change/proposal.md'),
				'# Proposal\n\n## What Changes\n\n- **BREAKING**: Test archive.\n\n## Impact\n\nTools.\n'
			);
			expect(f.run('archive', 'test-change', skip).status).toBe(0);
			expect(f.run('archive', 'test-change', skip).status).toBe(0);
			expect(f.read('CHANGELOG.md').match(/openspec-archive:/g)).toHaveLength(
				1
			);
			expect(f.read('CHANGELOG.md')).toContain('**BREAKING**');
			expect(existsSync(join(f.root, 'openspec/specs/synced.md'))).toBe(
				skip === 'false'
			);
			expect(
				f.data().calls.filter(([tool]) => tool === 'openspec')
			).toHaveLength(1);
			expect(f.data().calls.some(([, action]) => action === 'buildx')).toBe(
				false
			);
		}
	});

	it('reports archive/write failures and recovers notes without a second archive', () => {
		const f = fixture();
		mkdirSync(join(f.root, 'openspec/changes/test-change'));
		writeFileSync(
			join(f.root, 'openspec/changes/test-change/proposal.md'),
			'# Proposal\n\n## What Changes\n\n- Add archive notes.\n'
		);
		const before = f.read('CHANGELOG.md');
		f.faults({ archiveFailure: true });
		expect(f.run('archive', 'test-change').status).not.toBe(0);
		expect(f.read('CHANGELOG.md')).toBe(before);
		f.faults({ archiveFailure: false, writeFailure: 'CHANGELOG.md' });
		expect(f.run('archive', 'test-change').status).not.toBe(0);
		expect(f.read('CHANGELOG.md')).toBe(before);
		expect(
			existsSync(
				join(f.root, 'openspec/changes/archive/2026-12-07-test-change')
			)
		).toBe(true);
		f.faults({ writeFailure: undefined });
		expect(f.run('archive', 'test-change').status).toBe(0);
		expect(f.read('CHANGELOG.md').match(/openspec-archive:/g)).toHaveLength(1);
		expect(f.data().calls.filter(([tool]) => tool === 'openspec')).toHaveLength(
			2
		);
	});
});

describe('release workflow', { timeout: 60_000 }, () => {
	it('publishes an annotated Git release and matching multi-platform version/latest images', () => {
		const f = fixture();
		const result = f.run('release', 'patch');
		expect(result.stderr, result.stdout).not.toContain(
			'Workflow did not complete'
		);
		expect(result.status, result.stderr).toBe(0);
		expect(JSON.parse(f.read('package.json')).version).toBe('0.0.2');
		expect(f.git('cat-file', '-t', 'v0.0.2')).toBe('tag');
		expect(f.git('rev-parse', 'v0.0.2^{}')).toBe(
			f.git('rev-parse', 'origin/main')
		);
		expect(f.git('show', '--format=%B', '--no-patch', 'HEAD')).toContain(
			'Co-authored-by: Copilot'
		);
		expect(
			f
				.git('diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')
				.split('\n')
		).toEqual(['CHANGELOG.md', 'package-lock.json', 'package.json']);
		expect(f.data().image?.commit).toBe(f.git('rev-parse', 'HEAD'));
		expect(f.data().latest).toBe(true);
		expect(f.data().latestDigest).toBe(`sha256:${'a'.repeat(64)}`);
		expect(result.stdout).toContain('linux/amd64,linux/arm64');
		expect(result.stdout).toContain('Latest matches version digest');
		expect(existsSync(join(f.root, '.git/zkoyomi-workflow/release'))).toBe(
			false
		);
		expect(JSON.stringify(f.data().calls)).not.toContain('fixture-token');
	});

	it('rejects invalid preconditions and failed validation before release mutation', () => {
		for (const problem of [
			'dirty',
			'validation',
			'registry',
			'authentication',
			'existing-image',
			'platform',
			'tag',
			'notes',
			'bump'
		]) {
			const f = fixture();
			if (problem === 'dirty')
				writeFileSync(join(f.root, 'unrelated.txt'), 'Keep me');
			if (problem === 'validation') f.faults({ validationFailure: true });
			if (problem === 'registry') f.faults({ registryFailure: true });
			if (problem === 'authentication')
				rmSync(join(f.root, '.git/docker/config.json'));
			if (problem === 'existing-image') {
				f.faults({
					image: {
						version: '0.0.2',
						commit: f.git('rev-parse', 'HEAD'),
						labelVersion: '0.0.2',
						platforms: ['linux/amd64', 'linux/arm64']
					}
				});
			}
			if (problem === 'platform') f.faults({ builderPlatforms: 'linux/arm64' });
			if (problem === 'tag') f.git('tag', 'v0.0.2');
			if (problem === 'notes') {
				writeFileSync(
					join(f.root, 'CHANGELOG.md'),
					'# Changelog\n\n## [Unreleased]\n'
				);
				f.git('add', '.');
				f.git('commit', '-m', 'Empty notes');
				f.git('push', 'origin', 'main');
			}
			const head = f.git('rev-parse', 'HEAD');
			const before = f.read('package.json');
			const imageBefore = f.data().image;
			expect(
				f.run('release', problem === 'bump' ? 'invalid' : 'patch').status
			).not.toBe(0);
			expect(f.read('package.json')).toBe(before);
			expect(f.git('rev-parse', 'HEAD')).toBe(head);
			expect(f.data().image).toEqual(imageBefore);
			expect(existsSync(join(f.root, '.git/zkoyomi-workflow/release'))).toBe(
				false
			);
		}
	});

	it('recovers a partial metadata write without overwriting unrelated edits', () => {
		const f = fixture();
		f.faults({ writeFailure: 'package-lock.json' });
		expect(f.run('release', 'patch').status).not.toBe(0);
		expect(JSON.parse(f.read('package.json')).version).toBe('0.0.2');
		expect(JSON.parse(f.read('package-lock.json')).version).toBe('0.0.1');
		writeFileSync(join(f.root, 'unrelated.txt'), 'Keep me');
		expect(f.run('release-resume', '0.0.2').status).not.toBe(0);
		expect(f.read('unrelated.txt')).toBe('Keep me');
		rmSync(join(f.root, 'unrelated.txt'));
		f.faults({ writeFailure: undefined });
		expect(f.run('release-resume', '0.0.2').status).toBe(0);
		expect(JSON.parse(f.read('package-lock.json')).version).toBe('0.0.2');
	});

	it('resumes after a version push or latest failure without another bump, commit, or build', () => {
		for (const fault of ['buildFailureAfterPush', 'latestFailure'] as const) {
			const f = fixture();
			f.faults({ [fault]: true });
			expect(f.run('release', 'patch').status).not.toBe(0);
			const commit = f.git('rev-parse', 'HEAD');
			expect(f.run('release-resume', '0.0.3').status).not.toBe(0);
			f.faults({ [fault]: false });
			const result = f.run('release-resume', '0.0.2');
			expect(result.status, result.stderr).toBe(0);
			expect(f.git('rev-parse', 'HEAD')).toBe(commit);
			expect(
				f
					.data()
					.calls.filter(
						(call) =>
							call[0] === 'docker' &&
							call[1] === 'buildx' &&
							call[2] === 'build'
					)
			).toHaveLength(1);
		}
	});

	it('rejects incomplete or mismatched images without Git publication or latest', () => {
		for (const fault of ['missingArm64', 'wrongProvenance'] as const) {
			const f = fixture();
			const base = f.git('rev-parse', 'origin/main');
			f.faults({ [fault]: true });
			expect(f.run('release', 'patch').status).not.toBe(0);
			expect(f.git('rev-parse', 'origin/main')).toBe(base);
			expect(f.data().latest).toBeUndefined();
		}
	});

	it('leaves latest unchanged on rejected Git push and resumes the same release', () => {
		const f = fixture();
		const hook = join(f.remote, 'hooks/pre-receive');
		writeFileSync(hook, '#!/bin/sh\nexit 1\n');
		chmodSync(hook, 0o755);
		const base = f.git('rev-parse', 'origin/main');
		expect(f.run('release', 'patch').status).not.toBe(0);
		expect(f.git('rev-parse', 'origin/main')).toBe(base);
		expect(f.data().latest).toBeUndefined();
		rmSync(hook);
		expect(f.run('release-resume', '0.0.2').status).toBe(0);
		expect(f.data().calls.filter((call) => call[2] === 'build')).toHaveLength(
			1
		);
	});

	it('rejects stale release recovery and a pre-existing workflow lock without altering them', () => {
		const f = fixture();
		const lock = join(f.root, '.git/zkoyomi-workflow/lock');
		mkdirSync(lock, { recursive: true });
		writeFileSync(join(lock, 'owner'), 'fixture-owner\n');
		expect(f.run('release', 'patch').status).not.toBe(0);
		expect(readFileSync(join(lock, 'owner'), 'utf8')).toBe('fixture-owner\n');
		rmSync(lock, { recursive: true });
		f.faults({ latestFailure: true });
		expect(f.run('release', 'patch').status).not.toBe(0);
		const other = join(f.root, '../other');
		f.git('clone', f.remote, other);
		f.git('-C', other, 'commit', '--allow-empty', '-m', 'New main');
		f.git('-C', other, 'push', 'origin', 'main');
		f.faults({ latestFailure: false });
		const result = f.run('release-resume', '0.0.2');
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('stale');
		expect(f.data().latest).toBeUndefined();
	});
});
