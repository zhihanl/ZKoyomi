import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4173';

export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: false,
	workers: 1,
	reporter: 'list',
	use: {
		baseURL,
		trace: 'retain-on-failure',
		...devices['Desktop Chrome']
	},
	...(process.env.PLAYWRIGHT_BASE_URL
		? {}
		: {
				webServer: {
					command: 'npm run dev -- --host 0.0.0.0 --port 4173',
					url: 'http://127.0.0.1:4173',
					reuseExistingServer: !process.env.CI,
					timeout: 30_000
				}
			})
});
