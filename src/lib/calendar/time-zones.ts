export interface TimeZoneOption {
	id: string;
	city: string;
	name: string;
	shortName: string;
	offset: string;
}

const regionalSuggestions: Record<string, string[]> = {
	Africa: [
		'Africa/Cairo',
		'Africa/Johannesburg',
		'Africa/Lagos',
		'Africa/Nairobi'
	],
	America: [
		'America/Anchorage',
		'America/Chicago',
		'America/Denver',
		'America/Los_Angeles',
		'America/New_York',
		'America/Phoenix',
		'America/Sao_Paulo',
		'America/Toronto',
		'Pacific/Honolulu'
	],
	Asia: [
		'Asia/Dubai',
		'Asia/Kolkata',
		'Asia/Seoul',
		'Asia/Shanghai',
		'Asia/Singapore',
		'Asia/Tokyo'
	],
	Atlantic: ['Atlantic/Azores', 'Atlantic/Reykjavik'],
	Australia: [
		'Australia/Adelaide',
		'Australia/Brisbane',
		'Australia/Perth',
		'Australia/Sydney'
	],
	Europe: [
		'Europe/Berlin',
		'Europe/London',
		'Europe/Moscow',
		'Europe/Paris',
		'Europe/Rome'
	],
	Indian: ['Indian/Maldives', 'Indian/Mauritius'],
	Pacific: ['Pacific/Auckland', 'Pacific/Fiji', 'Pacific/Guam'],
	UTC: ['UTC']
};

function timeZoneName(
	timeZone: string,
	style: 'long' | 'short' | 'longOffset',
	instant: Date
): string {
	const part = new Intl.DateTimeFormat('en', {
		timeZone,
		timeZoneName: style
	})
		.formatToParts(instant)
		.find((value) => value.type === 'timeZoneName');
	return part?.value ?? timeZone;
}

export function supportedTimeZones(): string[] {
	const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return [
		...new Set([
			'UTC',
			...(browserZone ? [browserZone] : []),
			...Intl.supportedValuesOf('timeZone')
		])
	].sort();
}

export function timeZoneCity(timeZone: string): string {
	const city = timeZone.split('/').at(-1) ?? timeZone;
	return city.replaceAll('_', ' ');
}

export function timeZoneOffset(timeZone: string, instant = new Date()): string {
	const offset = timeZoneName(timeZone, 'longOffset', instant);
	return offset === 'GMT' ? 'GMT+00:00' : offset;
}

export function describeTimeZone(
	timeZone: string,
	instant = new Date()
): TimeZoneOption {
	const city = timeZoneCity(timeZone);
	const name = timeZoneName(timeZone, 'long', instant);
	let shortName = timeZoneName(timeZone, 'short', instant);
	// Use a named label when Intl returns only an offset for the short form.
	if (/^GMT[+-]/.test(shortName) && !/^GMT[+-]/.test(name)) {
		shortName =
			name === 'Singapore Standard Time'
				? 'SGT'
				: (name.match(/\b[A-Z]/g)?.join('') ?? city);
	}
	return {
		id: timeZone,
		city,
		name,
		shortName,
		offset: timeZoneOffset(timeZone, instant)
	};
}

export function suggestedTimeZones(
	timeZone: string,
	zones = supportedTimeZones()
): string[] {
	const region = timeZone.split('/')[0] ?? 'UTC';
	const available = new Set(zones);
	return [
		...new Set(
			[timeZone, ...(regionalSuggestions[region] ?? ['UTC'])].filter((zone) =>
				available.has(zone)
			)
		)
	];
}

export function searchTimeZones(
	query: string,
	zones = supportedTimeZones(),
	instant = new Date()
): TimeZoneOption[] {
	const normalizedQuery = query.trim().toLocaleLowerCase();
	return zones
		.map((zone) => describeTimeZone(zone, instant))
		.filter((option) =>
			[
				option.id,
				option.city,
				option.name,
				option.shortName,
				option.offset,
				option.offset.replace(/^(GMT[+-])0/, '$1')
			].some((value) => value.toLocaleLowerCase().includes(normalizedQuery))
		);
}
