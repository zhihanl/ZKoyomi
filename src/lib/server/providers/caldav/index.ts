export { invalidateCaldav } from './shared.js';
export { listCaldavCalendars, testCaldavConnection } from './discovery.js';
export {
	fetchCaldavItems,
	fetchCaldavItemSource,
	fetchCaldavTasks,
	searchCaldavItems
} from './read.js';
export { fetchCaldavSyncSnapshot } from './sync.js';
export {
	createCaldavItem,
	deleteCaldavItem,
	patchCaldavItem
} from './write.js';

import { invalidateCaldav } from './shared.js';

export function resetCaldavForTests(): void {
	invalidateCaldav();
}
