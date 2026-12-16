import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4173';

/**
 * Tests tagged `@radicale` read or write the shared seeded CalDAV server and
 * run one at a time; every other test stubs the API with `page.route` and
 * runs in parallel. The `mocked` project runs first so cheap failures surface
 * before the serial suite starts.
 */
export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: true,
	// Half the cores leaves room for the dev server and the browsers themselves.
	workers: '50%',
	reporter: 'list',
	use: {
		baseURL,
		trace: 'retain-on-failure',
		...devices['Desktop Chrome']
	},
	projects: [
		{ name: 'mocked', grepInvert: /@radicale/ },
		{
			name: 'radicale',
			grep: /@radicale/,
			fullyParallel: false,
			workers: 1,
			dependencies: ['mocked']
		}
	],
	...(process.env.PLAYWRIGHT_BASE_URL
		? {}
		: {
				// The production bundle serves parallel cold loads far faster than the dev
				// server's on-demand compilation, and it is what a release ships.
				webServer: {
					command:
						'npm run build && npm run preview -- --host 0.0.0.0 --port 4173',
					url: 'http://127.0.0.1:4173',
					reuseExistingServer: !process.env.CI,
					timeout: 180_000
				}
			})
});
