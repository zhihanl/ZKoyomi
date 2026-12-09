import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { HttpError } from '../errors.js';

/**
 * A single JSON document under `data/` with serialized read-modify-write
 * updates and crash-safe replacement, for state only this server mutates.
 */
export function createJsonStore<T>(
	file: string,
	validate: (value: unknown) => T,
	empty: () => T,
	label: string
) {
	let tail: Promise<unknown> = Promise.resolve();

	async function read(): Promise<T> {
		let contents: string;
		try {
			contents = await readFile(file, 'utf8');
		} catch (error) {
			if (
				error &&
				typeof error === 'object' &&
				'code' in error &&
				error.code === 'ENOENT'
			)
				return empty();
			throw new HttpError(500, `Could not read ${label}`);
		}
		try {
			return validate(JSON.parse(contents));
		} catch {
			throw new HttpError(
				500,
				`Saved ${label} is invalid; restore or remove ${file}`
			);
		}
	}

	async function write(value: T): Promise<void> {
		const directory = dirname(file);
		const temporary = `${file}.${randomUUID()}.tmp`;
		let created = false;
		let committed = false;
		try {
			await mkdir(directory, { recursive: true, mode: 0o700 });
			const handle = await open(temporary, 'wx', 0o600);
			created = true;
			try {
				await handle.writeFile(`${JSON.stringify(value, null, '\t')}\n`);
				await handle.sync();
			} finally {
				await handle.close();
			}
			await rename(temporary, file);
			committed = true;
		} catch {
			throw new HttpError(500, `Could not save ${label}`);
		} finally {
			if (created && !committed) await unlink(temporary).catch(() => undefined);
		}
	}

	function update(mutate: (current: T) => T | Promise<T>): Promise<T> {
		const result = tail.then(async () => {
			const next = validate(await mutate(await read()));
			await write(next);
			return next;
		});
		tail = result.catch(() => undefined);
		return result;
	}

	return { read, update, file };
}
