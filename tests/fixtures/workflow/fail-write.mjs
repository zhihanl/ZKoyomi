import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';

const fixture = join(process.cwd(), '.git/fixture.json');
const original = fs.renameSync;
fs.renameSync = (source, destination) => {
	const data = JSON.parse(fs.readFileSync(fixture, 'utf8'));
	if (
		data.writeFailure &&
		typeof destination === 'string' &&
		resolve(destination) === join(process.cwd(), data.writeFailure)
	) {
		throw new Error('Fixture atomic write failed');
	}
	return original(source, destination);
};
syncBuiltinESMExports();
