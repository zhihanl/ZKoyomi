import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
	emptyPresentation,
	mutatePresentation,
	validatePresentation,
	type CalendarPresentation,
	type PresentationMutation
} from '../calendar/presentation.js';
import { HttpError } from './errors.js';

export function createPresentationRepository(
	file = resolve(process.cwd(), 'data/calendar-presentation.json')
) {
	let tail: Promise<unknown> = Promise.resolve();
	function snapshot(presentation: CalendarPresentation) {
		return {
			presentation,
			revision: createHash('sha256')
				.update(JSON.stringify(presentation))
				.digest('hex')
		};
	}
	async function read() {
		let raw: string;
		try {
			raw = await readFile(file, 'utf8');
		} catch (error) {
			if (
				error &&
				typeof error === 'object' &&
				'code' in error &&
				error.code === 'ENOENT'
			)
				return snapshot(emptyPresentation());
			throw new HttpError(500, 'Could not read calendar presentation');
		}
		try {
			return snapshot(validatePresentation(JSON.parse(raw)));
		} catch {
			throw new HttpError(
				500,
				'Saved calendar presentation is invalid; restore it before saving changes'
			);
		}
	}
	function mutate(
		revision: string,
		mutation: PresentationMutation,
		calendarIds: string[]
	) {
		const result = tail.then(async () => {
			const current = await read();
			if (current.revision !== revision)
				throw new HttpError(
					409,
					'Sidebar changed in another browser. Review the refreshed sidebar and retry.',
					true
				);
			let next: CalendarPresentation;
			try {
				next = mutatePresentation(current.presentation, mutation, calendarIds);
			} catch (error) {
				throw new HttpError(
					400,
					error instanceof Error ? error.message : 'Invalid sidebar change'
				);
			}
			const temporary = `${file}.${randomUUID()}.tmp`;
			let created = false;
			let committed = false;
			try {
				await mkdir(dirname(file), { recursive: true, mode: 0o700 });
				const handle = await open(temporary, 'wx', 0o600);
				created = true;
				try {
					await handle.writeFile(`${JSON.stringify(next, null, '\t')}\n`);
					await handle.sync();
				} finally {
					await handle.close();
				}
				await rename(temporary, file);
				committed = true;
				const directory = await open(dirname(file), 'r');
				try {
					await directory.sync();
				} finally {
					await directory.close();
				}
			} catch {
				throw new HttpError(
					500,
					committed
						? 'Sidebar was replaced but durability could not be confirmed. Refresh before retrying.'
						: 'Could not save sidebar. Previous organisation is unchanged.'
				);
			} finally {
				if (created && !committed) await unlink(temporary);
			}
			return snapshot(next);
		});
		tail = result.then(
			() => undefined,
			() => undefined
		);
		return result;
	}
	return { read, mutate };
}
export const presentationRepository = createPresentationRepository();
