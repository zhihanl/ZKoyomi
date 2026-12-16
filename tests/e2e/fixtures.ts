import { test as base, expect, type Page } from '@playwright/test';
import { emptyPresentation } from '../../src/lib/calendar/presentation.js';

export const test = base.extend({
	page: async ({ page }, use) => {
		await page.route('**/api/calendar-presentation', (route) =>
			route.fulfill(
				route.request().method() === 'GET'
					? {
							json: { presentation: emptyPresentation(), revision: '0' }
						}
					: {
							status: 405,
							json: { error: 'Presentation writes require a test backend' }
						}
			)
		);
		await use(page);
	}
});

export { expect };

/**
 * Deletes an item through the API the way the app does: with a JSON body, so
 * the production server's cross-site form check accepts the request.
 */
export function deleteItem(
	page: Page,
	id: string,
	options: Record<string, unknown> = {}
) {
	return page.request.delete(`/api/items/${encodeURIComponent(id)}`, {
		data: options
	});
}
