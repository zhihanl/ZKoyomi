import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface LockPackage {
	dev?: boolean;
	optional?: boolean;
	os?: string[];
	cpu?: string[];
	hasInstallScript?: boolean;
	gypfile?: boolean;
}

/**
 * The production image copies one native-platform `npm ci --omit=dev` into
 * both architecture images (see Dockerfile), which is only sound while no
 * runtime dependency ships platform-specific code.
 */
describe('runtime dependencies', () => {
	it('contain no platform-specific packages', () => {
		const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
			packages: Record<string, LockPackage>;
		};
		const platformSpecific = Object.entries(lock.packages)
			.filter(([name, entry]) => name !== '' && !entry.dev)
			.filter(
				([, entry]) =>
					(entry.os && entry.os.length > 0) ||
					(entry.cpu && entry.cpu.length > 0) ||
					entry.hasInstallScript ||
					entry.gypfile
			)
			.map(([name]) => name);
		expect(platformSpecific).toEqual([]);
	});
});
