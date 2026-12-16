import { defineConfig } from 'vitest/config';

/** Release-workflow tests: slow, spawn git and tool shims, run via `just test-workflow`. */
export default defineConfig({
	test: {
		include: ['tests/workflow/**/*.test.ts'],
		environment: 'node'
	}
});
