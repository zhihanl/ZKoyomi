const baseUrl = process.env.RADICALE_URL;

if (!baseUrl) {
	throw new Error('RADICALE_URL is required');
}

async function request(path, method, body, contentType) {
	return fetch(new URL(path, baseUrl), {
		method,
		headers: body ? { 'Content-Type': contentType } : {},
		body
	});
}

async function ensureCalendar(name, components) {
	const path = `/${name}/`;
	const probe = await request(
		path,
		'PROPFIND',
		'<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:allprop/></d:propfind>',
		'application/xml'
	);

	if (probe.status === 207) return;
	if (probe.status !== 404) {
		throw new Error(`Could not check calendar ${name}: HTTP ${probe.status} ${await probe.text()}`);
	}

	const body = `<?xml version="1.0"?>
<c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:set>
    <d:prop>
      <d:displayname>${name}</d:displayname>
      <c:supported-calendar-component-set>${components.map((component) => `<c:comp name="${component}"/>`).join('')}</c:supported-calendar-component-set>
    </d:prop>
  </d:set>
</c:mkcalendar>`;
	const created = await request(path, 'MKCALENDAR', body, 'application/xml');

	if (created.status !== 201) {
		throw new Error(`Could not create calendar ${name}: HTTP ${created.status} ${await created.text()}`);
	}
}

async function putCalendarObject(calendarName, filename, content) {
	const response = await request(
		`/${calendarName}/${filename}`,
		'PUT',
		content,
		'text/calendar; charset=utf-8'
	);

	if (!response.ok) {
		throw new Error(
			`Could not seed ${calendarName}/${filename}: HTTP ${response.status} ${await response.text()}`
		);
	}
}

function addDays(date, days) {
	const result = new Date(date);
	result.setUTCDate(result.getUTCDate() + days);
	return result;
}

function stamp(date) {
	return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function dateStamp(date) {
	return stamp(date).slice(0, 8);
}

function event(uid, summary, start, end, extra = '') {
	return `BEGIN:VEVENT
UID:${uid}@zkoyomi.local
DTSTAMP:${stamp(new Date())}
DTSTART:${stamp(start)}
DTEND:${stamp(end)}
SUMMARY:${summary}
${extra}END:VEVENT`;
}

function task(uid, summary, properties) {
	return `BEGIN:VTODO
UID:${uid}@zkoyomi.local
DTSTAMP:${stamp(new Date())}
SUMMARY:${summary}
${properties}END:VTODO`;
}

function calendar(component) {
	return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//ZKoyomi//Development Seed//EN
CALSCALE:GREGORIAN
${component}
END:VCALENDAR
`.replace(/\n/g, '\r\n');
}

const now = new Date();
const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
const at = (dayOffset, hour, minute = 0) => {
	const date = addDays(monday, dayOffset);
	date.setUTCHours(hour, minute, 0, 0);
	return date;
};

await ensureCalendar('calendar', ['VEVENT', 'VTODO']);

const events = [
	event('overlap-a', 'Planning session', at(0, 9), at(0, 10)),
	event('overlap-b', 'Design review', at(0, 9, 30), at(0, 10, 30)),
	event('recurring', 'Weekly team sync', at(1, 11), at(1, 12), 'RRULE:FREQ=WEEKLY;COUNT=4\n'),
	`BEGIN:VEVENT
UID:multi-day@zkoyomi.local
DTSTAMP:${stamp(new Date())}
DTSTART;VALUE=DATE:${dateStamp(at(2, 0))}
DTEND;VALUE=DATE:${dateStamp(at(5, 0))}
SUMMARY:Project offsite
END:VEVENT`
];

for (const [index, item] of events.entries()) {
	await putCalendarObject('calendar', `event-${index + 1}.ics`, calendar(item));
}

const tasks = [
	task(
		'start-due-task',
		'Prepare agenda',
		`DTSTART:${stamp(at(0, 13))}
DUE:${stamp(at(0, 14))}
STATUS:NEEDS-ACTION
`
	),
	task(
		'due-only-task',
		'Send weekly update',
		`DUE:${stamp(at(4, 17))}
STATUS:NEEDS-ACTION
`
	),
	task(
		'all-day-task',
		'Review roadmap',
		`DTSTART;VALUE=DATE:${dateStamp(at(1, 0))}
STATUS:NEEDS-ACTION
`
	),
	task(
		'completed-task',
		'Confirm venue',
		`DTSTART:${stamp(at(2, 10))}
DUE:${stamp(at(2, 10, 30))}
STATUS:COMPLETED
COMPLETED:${stamp(at(2, 10, 30))}
`
	),
	task('undated-task', 'Unscheduled task', 'STATUS:NEEDS-ACTION\n')
];

for (const [index, item] of tasks.entries()) {
	await putCalendarObject('calendar', `task-${index + 1}.ics`, calendar(item));
}

console.log(`Seeded Radicale calendars for the week of ${dateStamp(monday)}.`);
