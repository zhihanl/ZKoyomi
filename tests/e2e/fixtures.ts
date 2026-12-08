import { test as base, expect } from '@playwright/test';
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
