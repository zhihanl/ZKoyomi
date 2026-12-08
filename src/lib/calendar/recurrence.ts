import { Temporal } from 'temporal-polyfill';
import type {
	CalendarItem,
	ItemPatch,
	RecurrenceDay,
	RecurrenceRule
} from './types.js';

export const recurrenceDays: RecurrenceDay[] = [
	'SU',
	'MO',
	'TU',
	'WE',
	'TH',
	'FR',
	'SA'
];

export function isRecurrenceDay(value: unknown): value is RecurrenceDay {
	return recurrenceDays.some((day) => day === value);
}

export function recurrenceRuleError(rule: RecurrenceRule): string | null {
	if (
		rule.interval !== undefined &&
		(!Number.isSafeInteger(rule.interval) || rule.interval < 1)
	)
		return 'Recurrence interval must be a positive integer';
	if (
		rule.count !== undefined &&
		(!Number.isSafeInteger(rule.count) || rule.count < 1)
	)
		return 'Occurrence count must be a positive integer';
	if (rule.count !== undefined && rule.until !== undefined)
		return 'Choose an end date or an occurrence count, not both';
	if (rule.until !== undefined) {
		try {
			if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.until))
				return 'End date must be a valid date';
			Temporal.PlainDate.from(rule.until, { overflow: 'reject' });
		} catch {
			return 'End date must be a valid date';
		}
	}
	if (
		rule.byDay !== undefined &&
		(!rule.byDay.length ||
			rule.byDay.some((day) => !isRecurrenceDay(day)) ||
			new Set(rule.byDay).size !== rule.byDay.length ||
			!['weekly', 'monthly'].includes(rule.frequency))
	)
		return 'Choose distinct weekdays for a weekly or monthly repeat';
	if (
		rule.bySetPos !== undefined &&
		(rule.frequency !== 'monthly' ||
			rule.byDay?.length !== 1 ||
			!Number.isInteger(rule.bySetPos) ||
			![1, 2, 3, 4, 5, -1].includes(rule.bySetPos))
	)
		return 'Monthly weekday position must be first through fifth or last';
	if (rule.frequency === 'monthly' && rule.byDay && rule.bySetPos === undefined)
		return 'Choose a position for the monthly weekday';
	if (
		rule.frequency === 'none' &&
		(rule.byDay ||
			rule.bySetPos !== undefined ||
			rule.count !== undefined ||
			rule.until !== undefined)
	)
		return 'A non-repeating entry cannot have recurrence options';
	if (
		rule.custom &&
		(rule.byDay ||
			rule.bySetPos !== undefined ||
			rule.count !== undefined ||
			rule.until !== undefined)
	)
		return 'Preserved custom recurrence cannot be combined with editable recurrence options';
	return null;
}

/** Unsupported imported rules stay untouched instead of losing their extra clauses. */
export function editableRecurrence(
	rule: RecurrenceRule | null | undefined,
	timeZone: string
): RecurrenceRule | null {
	if (!rule?.custom) return rule ?? null;
	const lines = rule.custom.split(/\r?\n/);
	const rules = lines.filter((line) => line.startsWith('RRULE:'));
	if (
		rules.length !== 1 ||
		lines.some((line) => !/^(RRULE|EXDATE)(;|:)/.test(line))
	)
		return null;
	const parts = new Map<string, string>();
	for (const part of rules[0].slice(6).split(';')) {
		const [key, value, extra] = part.split('=');
		if (
			!value ||
			extra ||
			parts.has(key) ||
			![
				'FREQ',
				'INTERVAL',
				'BYDAY',
				'BYSETPOS',
				'COUNT',
				'UNTIL',
				'WKST'
			].includes(key)
		)
			return null;
		parts.set(key, value);
	}
	if (parts.has('WKST') && parts.get('WKST') !== 'MO') return null;
	const frequency = parts.get('FREQ')?.toLowerCase();
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency ?? ''))
		return null;
	const parsed: RecurrenceRule = {
		frequency: frequency as RecurrenceRule['frequency']
	};
	for (const [key, property] of [
		['INTERVAL', 'interval'],
		['COUNT', 'count'],
		['BYSETPOS', 'bySetPos']
	] as const) {
		const value = parts.get(key);
		if (value !== undefined) {
			if (!/^-?\d+$/.test(value)) return null;
			parsed[property] = Number(value);
		}
	}
	if (parts.has('BYDAY')) {
		const days = parts.get('BYDAY')!.split(',');
		const ordinal =
			days.length === 1
				? /^(-1|[1-5])(SU|MO|TU|WE|TH|FR|SA)$/.exec(days[0])
				: null;
		if (
			ordinal &&
			parsed.frequency === 'monthly' &&
			parsed.bySetPos === undefined &&
			isRecurrenceDay(ordinal[2])
		) {
			parsed.byDay = [ordinal[2]];
			parsed.bySetPos = Number(ordinal[1]);
		} else {
			if (!days.every(isRecurrenceDay)) return null;
			parsed.byDay = days;
		}
	}
	const until = parts.get('UNTIL');
	if (until) {
		const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(
			until
		);
		if (!match) return null;
		const date = `${match[1]}-${match[2]}-${match[3]}`;
		parsed.until = match[7]
			? Temporal.Instant.from(`${date}T${match[4]}:${match[5]}:${match[6]}Z`)
					.toZonedDateTimeISO(timeZone)
					.toPlainDate()
					.toString()
			: date;
	}
	return recurrenceRuleError(parsed) ? null : parsed;
}

export function detachesOccurrence(patch: ItemPatch): boolean {
	return (
		patch.scope === 'occurrence' &&
		(patch.status === 'COMPLETED' ||
			Object.entries(patch).some(
				([key, value]) =>
					value !== undefined &&
					![
						'scope',
						'etag',
						'seriesEtag',
						'status',
						'confirmRecurrenceChange',
						'notifyParticipants'
					].includes(key)
			))
	);
}

export function isRecurring(
	item: Pick<CalendarItem, 'recurrence' | 'recurrenceRule'>
): boolean {
	return (
		Boolean(item.recurrence) ||
		Boolean(
			item.recurrenceRule &&
			(item.recurrenceRule.frequency !== 'none' || item.recurrenceRule.custom)
		)
	);
}

export function recurrenceSummary(
	rule: RecurrenceRule | null | undefined
): string {
	if (rule?.custom) return 'Custom repeat (preserved)';
	if (!rule || rule.frequency === 'none') return 'Recurring series';
	const names = {
		daily: 'Daily',
		weekly: 'Weekly',
		monthly: 'Monthly',
		yearly: 'Yearly'
	};
	const summary =
		rule.interval && rule.interval > 1
			? `Every ${rule.interval} ${rule.frequency === 'daily' ? 'days' : rule.frequency === 'weekly' ? 'weeks' : rule.frequency === 'monthly' ? 'months' : 'years'}`
			: names[rule.frequency];
	return [
		summary,
		rule.byDay
			? `on ${rule.byDay.map((day) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][recurrenceDays.indexOf(day)]).join(', ')}`
			: '',
		rule.bySetPos
			? `(${rule.bySetPos === -1 ? 'last' : `week ${rule.bySetPos}`})`
			: '',
		rule.until ? `until ${rule.until}` : '',
		rule.count ? `for ${rule.count} occurrences` : ''
	]
		.filter(Boolean)
		.join(' ');
}

export function sameRecurrenceRule(
	a: RecurrenceRule | null | undefined,
	b: RecurrenceRule | null | undefined
): boolean {
	if (a?.custom || b?.custom) return a?.custom === b?.custom;
	return (
		(a?.frequency ?? 'none') === (b?.frequency ?? 'none') &&
		(a?.interval ?? 1) === (b?.interval ?? 1) &&
		[...(a?.byDay ?? [])].sort().join(',') ===
			[...(b?.byDay ?? [])].sort().join(',') &&
		a?.bySetPos === b?.bySetPos &&
		a?.count === b?.count &&
		a?.until === b?.until
	);
}
