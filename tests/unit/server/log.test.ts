import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	configuredLogLevel,
	createLogger,
	describeError,
	formatLogLine,
	redactUrl
} from '#lib/server/log.js';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('server logger', () => {
	it('prefixes every line with an ISO timestamp, level, and scope', () => {
		const line = formatLogLine(
			'info',
			'Google',
			'Fetched events',
			{ calendar: 'cal-1', items: 12, duration: '18ms' },
			new Date('2026-12-09T20:00:00.000Z')
		);
		expect(line).toBe(
			'2026-12-09T20:00:00.000Z INFO  [Google] Fetched events calendar=cal-1 items=12 duration=18ms'
		);
	});

	it('quotes values with spaces, drops undefined, and masks sensitive keys', () => {
		const line = formatLogLine(
			'warn',
			'API',
			'Request failed',
			{
				path: '/api/items',
				error: 'Provider request failed',
				skipped: undefined,
				token: 'secret-value',
				list: ['a', 'b c']
			},
			new Date(0)
		);
		expect(line).toBe(
			'1970-01-01T00:00:00.000Z WARN  [API] Request failed path=/api/items error="Provider request failed" token=*** list=[a,"b c"]'
		);
	});

	it('routes each level to the matching console method and respects LOG_LEVEL', () => {
		const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
		const info = vi.spyOn(console, 'info').mockImplementation(() => {});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubEnv('LOG_LEVEL', 'info');
		const log = createLogger('Test');
		log.debug('hidden');
		log.info('shown');
		log.warn('shown');
		log.error('shown');
		expect(debug).not.toHaveBeenCalled();
		expect(info).toHaveBeenCalledTimes(1);
		expect(info.mock.calls[0][0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T[\d:.]+Z INFO {2}\[Test\] shown$/
		);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledTimes(1);
	});

	it('defaults to debug and ignores unknown levels', () => {
		vi.stubEnv('LOG_LEVEL', '');
		expect(configuredLogLevel()).toBe('debug');
		vi.stubEnv('LOG_LEVEL', 'verbose');
		expect(configuredLogLevel()).toBe('debug');
		vi.stubEnv('LOG_LEVEL', 'ERROR');
		expect(configuredLogLevel()).toBe('error');
	});

	it('derives child scopes', () => {
		const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
		vi.stubEnv('LOG_LEVEL', 'debug');
		createLogger('Sync').child('conn-1').debug('tick');
		expect(debug.mock.calls[0][0]).toContain('[Sync:conn-1] tick');
	});

	it('redacts OAuth and token query parameters in URLs', () => {
		expect(
			redactUrl('/api/sources/google/callback?code=abc&state=xyz&next=/')
		).toBe('/api/sources/google/callback?code=***&state=***&next=%2F');
		expect(redactUrl(new URL('https://h.test/p?access_token=1'))).toBe(
			'https://h.test/p?access_token=***'
		);
	});

	it('describes errors with status and code when present', () => {
		const error = Object.assign(new Error('boom'), { status: 502 });
		expect(describeError(error)).toEqual({ error: 'boom', status: 502 });
		expect(describeError({ code: 404, message: 'Not Found' })).toEqual({
			error: 'Not Found',
			code: 404
		});
		expect(describeError('oops')).toEqual({ error: 'oops' });
	});
});
