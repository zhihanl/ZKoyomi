import { expect, test } from '@playwright/test';

test('shows the app and follows the system color scheme', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'ZKoyomi home' })).toBeVisible();
	const font = await page.evaluate(async () => {
		const faces = await document.fonts.load('13px "Varela Round"');
		return {
			loaded:
				faces.length > 0 && faces.every((face) => face.status === 'loaded'),
			family: getComputedStyle(document.body).fontFamily
		};
	});
	expect(font.loaded).toBe(true);
	expect(font.family).toContain('Varela Round');
	const lightCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	await page.emulateMedia({ colorScheme: 'dark' });
	const darkCanvas = await page.locator('body').evaluate((body) => {
		return getComputedStyle(body).backgroundColor;
	});

	expect(darkCanvas).not.toBe(lightCanvas);
});
