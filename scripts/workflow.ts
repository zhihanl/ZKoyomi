import {
	existsSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const metadataFiles = [
	'package.json',
	'package-lock.json',
	'CHANGELOG.md'
];
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const changeName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const archiveIdentity = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('Expected a JSON object');
	}
	return value as Record<string, unknown>;
}

function json(path: string): Record<string, unknown> {
	return object(JSON.parse(readFileSync(path, 'utf8')));
}

export function bumpVersion(version: string, bump: string): string {
	if (!stableVersion.test(version))
		throw new Error(`Invalid stable SemVer: ${version}`);
	const [major, minor, patch] = version.split('.').map(BigInt);
	switch (bump) {
		case 'patch':
			return `${major}.${minor}.${patch + 1n}`;
		case 'minor':
			return `${major}.${minor + 1n}.0`;
		case 'major':
			return `${major + 1n}.0.0`;
		default:
			throw new Error('Release bump must be patch, minor, or major');
	}
}

export function versionedPackages(
	packageText: string,
	lockText: string,
	bump: string
): {
	previous: string;
	version: string;
	packageText: string;
	lockText: string;
} {
	const pkg = object(JSON.parse(packageText));
	const lock = object(JSON.parse(lockText));
	const root = object(object(lock.packages)['']);
	if (
		typeof pkg.version !== 'string' ||
		pkg.version !== lock.version ||
		pkg.version !== root.version
	) {
		throw new Error('Package and both lockfile versions must match');
	}
	const previous = pkg.version;
	const version = bumpVersion(previous, bump);
	pkg.version = lock.version = root.version = version;
	return {
		previous,
		version,
		packageText: JSON.stringify(pkg, null, '\t') + '\n',
		lockText: JSON.stringify(lock, null, '\t') + '\n'
	};
}

export function proposalNotes(proposal: string): string {
	const text = proposal.replace(/\r\n/g, '\n');
	const heading = /^## What Changes[ \t]*$/m.exec(text);
	const rest = heading ? text.slice(heading.index + heading[0].length) : '';
	const end = rest.search(/^## /m);
	const notes = (end < 0 ? rest : rest.slice(0, end)).trim();
	if (!notes || !/^- \S/m.test(notes)) {
		throw new Error(
			'Proposal must contain nonempty bullets under ## What Changes'
		);
	}
	return notes;
}

export function changelogParts(text: string): {
	before: string;
	notes: string;
	after: string;
} {
	const headings = [...text.matchAll(/^## (.+)$/gm)];
	if (
		!text.startsWith('# Changelog\n') ||
		headings[0]?.[1] !== '[Unreleased]'
	) {
		throw new Error(
			'Changelog must start with # Changelog and ## [Unreleased]'
		);
	}
	const versions = new Set<string>();
	for (const heading of headings.slice(1)) {
		const match = heading[1].match(/^\[(.+)\] - (\d{4}-\d{2}-\d{2})$/);
		if (!match || !stableVersion.test(match[1]) || versions.has(match[1])) {
			throw new Error('Malformed or duplicate changelog release section');
		}
		if (
			new Date(`${match[2]}T00:00:00Z`).toISOString().slice(0, 10) !== match[2]
		) {
			throw new Error('Invalid changelog release date');
		}
		versions.add(match[1]);
	}
	const markers = [...text.matchAll(/<!-- openspec-archive: (.+) -->/g)].map(
		(match) => match[1]
	);
	if (
		markers.some((id) => !archiveIdentity.test(id)) ||
		new Set(markers).size !== markers.length
	) {
		throw new Error('Invalid or duplicate archive identity marker');
	}
	const start = headings[0].index + headings[0][0].length;
	const end = headings[1]?.index ?? text.length;
	return {
		before: text.slice(0, start),
		notes: text.slice(start, end).trim(),
		after: text.slice(end)
	};
}

export function addArchive(text: string, id: string, notes: string): string {
	const parts = changelogParts(text);
	if (!archiveIdentity.test(id))
		throw new Error('Invalid archived change identity');
	const marker = `<!-- openspec-archive: ${id} -->`;
	if (text.includes(marker)) return text;
	const entry = `${marker}\n\n### ${id.slice(11)}\n\n${notes}\n\n[Archived proposal](openspec/changes/archive/${id}/proposal.md)`;
	return (
		`${parts.before}\n\n${entry}\n${parts.notes ? `\n${parts.notes}\n` : ''}\n${parts.after}`.trimEnd() +
		'\n'
	);
}

export function finalizeChangelog(
	text: string,
	version: string,
	date: string
): string {
	const parts = changelogParts(text);
	if (!stableVersion.test(version) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		throw new Error('Invalid release version or date');
	}
	if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
		throw new Error('Invalid release date');
	}
	if (!/^- \S/m.test(parts.notes))
		throw new Error('Unreleased notes must not be empty');
	if (text.includes(`## [${version}] - `))
		throw new Error('Release already exists in changelog');
	return (
		`${parts.before}\n\n## [${version}] - ${date}\n\n${parts.notes}\n\n${parts.after}`.trimEnd() +
		'\n'
	);
}

function atomicWrite(path: string, text: string): void {
	const temporary = join(dirname(path), `.zkoyomi-${randomUUID()}.tmp`);
	try {
		writeFileSync(temporary, text, { flag: 'wx', mode: 0o600, flush: true });
		renameSync(temporary, path);
	} finally {
		if (existsSync(temporary)) rmSync(temporary);
	}
}

function packages(bump: string) {
	return versionedPackages(
		readFileSync('package.json', 'utf8'),
		readFileSync('package-lock.json', 'utf8'),
		bump
	);
}

function initializeChangelog(): void {
	if (existsSync('CHANGELOG.md'))
		throw new Error('CHANGELOG.md already exists');
	let text = '# Changelog\n\n## [Unreleased]\n\n';
	for (const id of readdirSync('openspec/changes/archive').sort()) {
		if (archiveIdentity.test(id)) {
			text = addArchive(
				text,
				id,
				proposalNotes(
					readFileSync(`openspec/changes/archive/${id}/proposal.md`, 'utf8')
				)
			);
		}
	}
	atomicWrite('CHANGELOG.md', text);
}

type ArchiveState = {
	name: string;
	skipSpecs: string;
	notes: string;
	changelog: string;
	specs: string;
};

function specsFingerprint(directory = 'openspec/specs'): string {
	const hash = createHash('sha256');
	function visit(path: string): void {
		for (const entry of readdirSync(path, { withFileTypes: true }).sort(
			(a, b) => a.name.localeCompare(b.name)
		)) {
			const child = join(path, entry.name);
			hash.update(child);
			if (entry.isDirectory()) visit(child);
			else hash.update(readFileSync(child));
		}
	}
	visit(directory);
	return hash.digest('hex');
}

function matchingArchives(name: string): string[] {
	return readdirSync('openspec/changes/archive').filter(
		(id) => archiveIdentity.test(id) && id.slice(11) === name
	);
}

function archivePlan(
	name: string,
	skipSpecs: string,
	statePath: string
): string {
	if (!changeName.test(name) || !['false', 'true'].includes(skipSpecs)) {
		throw new Error(
			'Use a kebab-case change name and skip-specs=false or true'
		);
	}
	const text = readFileSync('CHANGELOG.md', 'utf8');
	changelogParts(text);
	const active = `openspec/changes/${name}/proposal.md`;
	if (existsSync(statePath)) {
		const pending = json(statePath);
		if (pending.name !== name || pending.skipSpecs !== skipSpecs) {
			throw new Error('A different archive is pending; finish it first');
		}
		if (existsSync(active)) {
			if (
				pending.specs !== specsFingerprint() ||
				pending.notes !== proposalNotes(readFileSync(active, 'utf8'))
			) {
				throw new Error(
					'Archive source/specs changed during a pending operation; inspect partial OpenSpec changes before retrying'
				);
			}
			return 'run';
		}
		return 'finish';
	}
	const matches = matchingArchives(name);
	if (!existsSync(active)) {
		if (
			matches.length === 1 &&
			text.includes(`<!-- openspec-archive: ${matches[0]} -->`)
		) {
			return 'done';
		}
		throw new Error('No active change or unambiguous completed workflow entry');
	}
	if (matches.length)
		throw new Error('Change name already archived; use a new unique name');
	const pending: ArchiveState = {
		name,
		skipSpecs,
		notes: proposalNotes(readFileSync(active, 'utf8')),
		changelog: text,
		specs: specsFingerprint()
	};
	atomicWrite(statePath, JSON.stringify(pending));
	return 'run';
}

function archiveFinish(statePath: string): void {
	const pending = json(statePath);
	if (
		typeof pending.name !== 'string' ||
		!changeName.test(pending.name) ||
		typeof pending.notes !== 'string' ||
		typeof pending.changelog !== 'string'
	) {
		throw new Error('Invalid pending archive state');
	}
	if (existsSync(`openspec/changes/${pending.name}`))
		throw new Error('OpenSpec archive is not complete');
	const matches = matchingArchives(pending.name);
	if (matches.length !== 1)
		throw new Error('Cannot identify the completed archive unambiguously');
	const current = readFileSync('CHANGELOG.md', 'utf8');
	const updated = addArchive(current, matches[0], pending.notes);
	if (updated !== current) {
		if (current !== pending.changelog)
			throw new Error(
				'Changelog changed during archive; preserve edits and reconcile pending notes before retrying'
			);
		atomicWrite('CHANGELOG.md', updated);
	}
	rmSync(statePath);
}

function releasePlan(bump: string, date: string) {
	const result = packages(bump);
	const changelog = finalizeChangelog(
		readFileSync('CHANGELOG.md', 'utf8'),
		result.version,
		date
	);
	return { ...result, changelog };
}

function releasePrepare(bump: string, date: string, state: string): void {
	if (existsSync(join(state, 'prepared'))) return;
	const result = releasePlan(bump, date);
	if (
		result.version !== readFileSync(join(state, 'version'), 'utf8').trim() ||
		result.previous !== readFileSync(join(state, 'previous'), 'utf8').trim()
	) {
		throw new Error('Pending version does not match package metadata');
	}
	for (const [index, file] of metadataFiles.entries()) {
		atomicWrite(join(state, `original-${index}`), readFileSync(file, 'utf8'));
		atomicWrite(
			join(state, `expected-${index}`),
			[result.packageText, result.lockText, result.changelog][index]
		);
	}
	atomicWrite(join(state, 'prepared'), 'ready\n');
}

function releaseApply(state: string, verifyOnly: boolean): void {
	const originalTexts = metadataFiles.map((_, index) =>
		readFileSync(join(state, `original-${index}`), 'utf8')
	);
	const plan = versionedPackages(
		originalTexts[0],
		originalTexts[1],
		readFileSync(join(state, 'bump'), 'utf8').trim()
	);
	if (
		plan.version !== readFileSync(join(state, 'version'), 'utf8').trim() ||
		plan.previous !== readFileSync(join(state, 'previous'), 'utf8').trim()
	) {
		throw new Error('Pending version does not match captured metadata');
	}
	const expectedTexts = [
		plan.packageText,
		plan.lockText,
		finalizeChangelog(
			originalTexts[2],
			plan.version,
			readFileSync(join(state, 'date'), 'utf8').trim()
		)
	];
	for (const [index, file] of metadataFiles.entries()) {
		const current = readFileSync(file, 'utf8');
		const expected = readFileSync(join(state, `expected-${index}`), 'utf8');
		if (expected !== expectedTexts[index])
			throw new Error(`Captured ${file} metadata changed`);
		const original = readFileSync(join(state, `original-${index}`), 'utf8');
		if (current !== expected && (verifyOnly || current !== original)) {
			throw new Error(
				`Unexpected changes to ${file}; recovery will not overwrite them`
			);
		}
	}
	if (!verifyOnly) {
		for (const [index, file] of metadataFiles.entries()) {
			atomicWrite(file, readFileSync(join(state, `expected-${index}`), 'utf8'));
		}
	}
}

const digestPattern = /^sha256:[a-f0-9]{64}$/;

export function manifestDigests(value: unknown): string[] {
	const manifest = object(value);
	if (
		typeof manifest.digest !== 'string' ||
		!digestPattern.test(manifest.digest) ||
		!Array.isArray(manifest.manifests)
	)
		throw new Error('Expected a registry index with a SHA256 digest');
	const children = manifest.manifests.map(object);
	const digests = ['amd64', 'arm64'].map((architecture) => {
		const matches = children.filter((child) => {
			if (
				object(child.annotations ?? {})['vnd.docker.reference.type'] ===
					'attestation-manifest' ||
				child.platform === undefined
			) {
				return false;
			}
			const platform = object(child.platform);
			return platform.os === 'linux' && platform.architecture === architecture;
		});
		if (
			matches.length !== 1 ||
			typeof matches[0].digest !== 'string' ||
			!digestPattern.test(matches[0].digest)
		) {
			throw new Error(
				`Missing or ambiguous linux/${architecture} runtime manifest`
			);
		}
		return matches[0].digest;
	});
	return [manifest.digest, ...digests];
}

export function verifyImage(
	value: unknown,
	architecture: string,
	version: string,
	commit: string
): void {
	const image = object(value);
	const labels = object(object(image.config).Labels);
	if (
		image.os !== 'linux' ||
		image.architecture !== architecture ||
		labels['org.opencontainers.image.version'] !== version ||
		labels['org.opencontainers.image.revision'] !== commit
	) {
		throw new Error(
			`Image provenance/platform mismatch for linux/${architecture}`
		);
	}
}

function authSource(): string {
	let config: Record<string, unknown>;
	try {
		config = object(JSON.parse(readFileSync(0, 'utf8')));
	} catch {
		throw new Error('Invalid Docker credential configuration');
	}
	const registries = [
		'https://index.docker.io/v1/',
		'docker.io',
		'index.docker.io'
	];
	const helpers = object(config.credHelpers ?? {});
	const helper =
		registries
			.map((key) => helpers[key])
			.find((value) => value !== undefined) ?? config.credsStore;
	if (helper !== undefined) {
		if (typeof helper === 'string' && /^[a-zA-Z0-9_.-]+$/.test(helper))
			return `helper:${helper}`;
		throw new Error('Invalid Docker credential helper configuration');
	}
	const auths = object(config.auths ?? {});
	for (const registry of registries) {
		const auth = object(auths[registry] ?? {}).auth;
		if (typeof auth === 'string' && /^[a-zA-Z0-9+/=]+$/.test(auth)) {
			const decoded = Buffer.from(auth, 'base64').toString('utf8');
			if (/^[^:]+:.+$/.test(decoded)) return 'inline';
		}
	}
	throw new Error(
		'No Docker Hub credentials configured; run just registry-login'
	);
}

function checkCredentials(): void {
	try {
		const credentials = object(JSON.parse(readFileSync(0, 'utf8')));
		if (
			typeof credentials.Username !== 'string' ||
			!credentials.Username ||
			typeof credentials.Secret !== 'string' ||
			!credentials.Secret
		)
			throw new Error();
	} catch {
		throw new Error(
			'Docker Hub credentials unavailable; run just registry-login'
		);
	}
}

function main(args: string[]): void {
	const [command, a, b, c, d] = args;
	switch (command) {
		case 'changelog-init':
			initializeChangelog();
			break;
		case 'archive-plan':
			console.log(archivePlan(a, b, c));
			break;
		case 'archive-finish':
			archiveFinish(a);
			break;
		case 'release-plan': {
			const result = releasePlan(a, b);
			console.log(`${result.previous} ${result.version}`);
			break;
		}
		case 'release-prepare':
			releasePrepare(a, b, c);
			break;
		case 'release-apply':
		case 'release-verify':
			releaseApply(a, command === 'release-verify');
			break;
		case 'record':
			if (!/^[a-z-]+$/.test(b) || /[\r\n]/.test(c))
				throw new Error('Invalid release state field');
			atomicWrite(join(a, b), c + '\n');
			break;
		case 'manifest':
			console.log(manifestDigests(json(a)).join(' '));
			break;
		case 'image':
			verifyImage(json(a), b, c, d);
			break;
		case 'auth-source':
			console.log(authSource());
			break;
		case 'auth-check':
			checkCredentials();
			break;
		default:
			throw new Error(`Unknown metadata operation: ${command}`);
	}
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	try {
		main(process.argv.slice(2));
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
