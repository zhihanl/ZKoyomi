import { describe, expect, it } from 'vitest';
import {
	parseAuthorizationUrl,
	parseCalendarSelection,
	parseSourceSettings
} from '#lib/calendar/sources-api.js';

const source = {
	id: 'src-1',
	name: 'Home',
	provider: 'caldav',
	url: 'https://dav.example/',
	authMethod: 'Digest',
	hasPassword: true,
	hasAccessToken: false,
	hasRefreshToken: false
};

describe('sources API parsing', () => {
	it('keeps known connection fields, drops unknown auth methods, and surfaces a notice', () => {
		const parsed = parseSourceSettings({
			revision: 'r1',
			googleEnabled: false,
			notice: 'Google connected',
			sources: [source, { ...source, id: 'src-2', authMethod: 'NTLM' }]
		});
		expect(parsed.notice).toBe('Google connected');
		expect(parsed.settings.revision).toBe('r1');
		expect(parsed.settings.sources[0]).toMatchObject({
			id: 'src-1',
			authMethod: 'Digest',
			username: undefined
		});
		expect(parsed.settings.sources[1]?.authMethod).toBeUndefined();
		expect(
			parseSourceSettings({ revision: 'r2', googleEnabled: true, sources: [] })
				.notice
		).toBeNull();
	});

	it('rejects malformed settings and connection metadata', () => {
		expect(() => parseSourceSettings({ revision: 1, sources: [] })).toThrow(
			'invalid response'
		);
		expect(() =>
			parseSourceSettings({
				revision: 'r1',
				googleEnabled: true,
				sources: [{ ...source, provider: 'exchange' }]
			})
		).toThrow('Connection metadata is invalid');
	});

	it('validates calendar discovery results', () => {
		const calendars = [{ id: 'c', name: 'C', color: '#000', enabled: true }];
		expect(parseCalendarSelection({ revision: 'r', calendars })).toEqual({
			revision: 'r',
			calendars
		});
		expect(() =>
			parseCalendarSelection({ revision: 'r', calendars: [{ id: 'c' }] })
		).toThrow('invalid response');
	});

	it('only accepts Google consent URLs on accounts.google.com', () => {
		expect(
			parseAuthorizationUrl({
				url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1'
			}).hostname
		).toBe('accounts.google.com');
		expect(() =>
			parseAuthorizationUrl({ url: 'https://evil.example/oauth' })
		).toThrow('destination is invalid');
		expect(() => parseAuthorizationUrl({})).toThrow('invalid response');
	});
});
