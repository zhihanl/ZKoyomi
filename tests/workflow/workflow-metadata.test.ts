import { describe, expect, it } from 'vitest';
import {
	addArchive,
	bumpVersion,
	changelogParts,
	finalizeChangelog,
	manifestDigests,
	proposalNotes,
	versionedPackages
} from '../../scripts/workflow';

describe('workflow metadata', () => {
	it('bumps stable versions and synchronizes both lockfile locations', () => {
		expect(bumpVersion('1.2.3', 'patch')).toBe('1.2.4');
		expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0');
		expect(bumpVersion('1.2.3', 'major')).toBe('2.0.0');
		const result = versionedPackages(
			'{"version":"0.0.1","private":true}',
			'{"version":"0.0.1","packages":{"":{"version":"0.0.1"}}}',
			'patch'
		);
		expect(JSON.parse(result.packageText)).toEqual({
			version: '0.0.2',
			private: true
		});
		expect(JSON.parse(result.lockText)).toEqual({
			version: '0.0.2',
			packages: { '': { version: '0.0.2' } }
		});
	});

	it('rejects invalid bumps and inconsistent versions before producing updates', () => {
		expect(() => bumpVersion('01.2.3', 'patch')).toThrow(
			'Invalid stable SemVer'
		);
		expect(() => bumpVersion('1.2.3', 'latest')).toThrow(
			'patch, minor, or major'
		);
		expect(() =>
			versionedPackages(
				'{"version":"1.2.3"}',
				'{"version":"1.2.3","packages":{"":{"version":"1.2.2"}}}',
				'patch'
			)
		).toThrow('must match');
	});

	it('keeps full proposal notes and archive identity through release and retries', () => {
		const notes = proposalNotes(
			'# Proposal\n\n## What Changes\n\n- **BREAKING**: Change an API.\n- Add settings.\n  - Keep preferences.\n\n## Impact\n\nNot a release note.\n'
		);
		expect(notes).toContain('- Keep preferences.');
		expect(notes).not.toContain('Impact');
		const id = '2026-12-07-test-change';
		const initial = '# Changelog\n\n## [Unreleased]\n\n';
		const archived = addArchive(initial, id, notes);
		const released = finalizeChangelog(archived, '0.0.2', '2026-12-07');
		expect(changelogParts(released).notes).toBe('');
		expect(released).toContain('## [0.0.2] - 2026-12-07');
		expect(released).toContain('**BREAKING**');
		expect(released).toContain(`openspec/changes/archive/${id}/proposal.md`);
		expect(addArchive(archived, id, notes)).toBe(archived);
		expect(addArchive(released, id, notes)).toBe(released);
	});

	it('rejects missing notes, malformed history, and duplicate releases', () => {
		expect(() =>
			proposalNotes('# Proposal\n\n## What Changes\n\n## Impact\n')
		).toThrow('nonempty bullets');
		expect(() =>
			finalizeChangelog(
				'# Changelog\n\n## [Unreleased]\n',
				'0.0.2',
				'2026-12-07'
			)
		).toThrow('must not be empty');
		expect(() =>
			changelogParts('# Changelog\n\n## [Unreleased]\n\n## [Unreleased]\n')
		).toThrow('Malformed');
	});

	it('counts runtime manifests, not attestation descriptors, as required platforms', () => {
		const digest = `sha256:${'a'.repeat(64)}`;
		const manifest = {
			digest,
			manifests: [
				{ digest, platform: { os: 'linux', architecture: 'amd64' } },
				{
					digest,
					annotations: { 'vnd.docker.reference.type': 'attestation-manifest' }
				}
			]
		};
		expect(() => manifestDigests(manifest)).toThrow('linux/arm64');
		manifest.manifests.push({
			digest,
			platform: { os: 'linux', architecture: 'arm64' }
		});
		expect(manifestDigests(manifest)).toEqual([digest, digest, digest]);
	});
});
