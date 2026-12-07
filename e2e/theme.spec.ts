import { expect, test } from '@playwright/test';

test('shows the app and follows the system color scheme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'ZKoyomi home' })).toBeVisible();
	const lightCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	await page.emulateMedia({ colorScheme: 'dark' });
	const darkCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	expect(darkCanvas).not.toBe(lightCanvas);
});
