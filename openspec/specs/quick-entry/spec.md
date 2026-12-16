# quick-entry Specification

## Purpose

TBD - created by archiving change improve-mobile-layout-and-quick-entry. Update Purpose after archive.

## Requirements

### Requirement: Natural-language quick entry

The system SHALL parse one line of text into an entry draft: a title plus any of date, start time, end or duration, calendar, kind, repeat rule, and reminder. Parsing SHALL be deterministic, take the right-most matching clause of each kind, remove recognised clauses from the title, and leave unrecognised or ambiguous text in the title. Anything not stated SHALL default from where the entry is added: kind, calendar, date, duration, and reminders.

#### Scenario: Timed event with calendar and repeat

- **WHEN** the user submits `Dentist tomorrow 3pm for 45 min #Personal every year !event remind 1 hour before` where a writable calendar is displayed as Personal
- **THEN** an event titled Dentist is created in Personal from 15:00 to 15:45 tomorrow, repeating yearly, with a one-hour popup reminder

#### Scenario: Repeating timed task

- **WHEN** the user submits `Standup every weekday 9am` in a task view
- **THEN** a task titled Standup starting at 09:00 on the next weekday with the default duration is created, repeating weekly on Monday through Friday

#### Scenario: Date-only task

- **WHEN** the user submits `Pay rent on the 1st` or `Pay rent Dec 1` in Inbox
- **THEN** a date-only task titled Pay rent due on that date is created

#### Scenario: Time range

- **WHEN** the user submits `Workshop fri 13:00-16:30`
- **THEN** the entry runs from 13:00 to 16:30 on the coming Friday

#### Scenario: Unmatched calendar tag stays in the title

- **WHEN** the user submits `Review #budget2027 tomorrow` and no writable calendar's display name starts with budget2027
- **THEN** the title is `Review #budget2027` and the date is tomorrow

#### Scenario: Calendar with spaces

- **WHEN** the user submits `Plan trip #"Work tasks"`
- **THEN** the entry goes to the calendar displayed as Work tasks and the title is Plan trip

#### Scenario: Plain title

- **WHEN** the user submits `Buy milk`
- **THEN** the entry uses only the context defaults and the title is Buy milk

#### Scenario: Ambiguous number

- **WHEN** the user submits `Order 3 chairs`
- **THEN** no time is parsed and the title is Order 3 chairs

### Requirement: Quick-entry preview

While the user types in a quick-entry field, the system SHALL show the parsed interpretation beneath it as the resulting title and one chip per recognised clause (date, time or range, duration, calendar with its colour, kind, repeat, reminder), updated on every change. Activating a chip SHALL remove that clause's text from the field. An empty title SHALL be reported and SHALL NOT be submitted.

#### Scenario: Chips while typing

- **WHEN** the user has typed `Gym tomorrow 7am every mon, wed`
- **THEN** the preview shows the title Gym and chips for tomorrow's date, 7:00 AM, and Weekly on Mon, Wed

#### Scenario: Remove a chip

- **WHEN** the user activates the repeat chip
- **THEN** `every mon, wed` is removed from the field and the chip disappears

#### Scenario: Only clauses, no title

- **WHEN** the field contains `tomorrow 3pm` and the user presses Enter
- **THEN** nothing is created and the preview explains that a title is required

### Requirement: Recognised tokens highlighted in place

The quick-entry field SHALL visibly mark, within the typed text itself, every span the parser will use as a field, tinted by the field it sets with the same colour as that field's chip and button, and SHALL update the marks on every change so the user can see which words will be consumed before submitting. Text that will remain in the title SHALL be unmarked. Marks SHALL align with the typed glyphs and SHALL NOT interfere with typing, selection, the caret, or assistive technology.

#### Scenario: Marks follow the parse

- **WHEN** the user types `Gym tomorrow 7am #Personal`
- **THEN** `tomorrow`, `7am`, and `#Personal` are marked in the date, time, and calendar tints while `Gym` is not marked

#### Scenario: Unrecognised text is not marked

- **WHEN** the user types `Order 3 chairs`
- **THEN** no part of the text is marked

#### Scenario: Marks and chips agree

- **WHEN** a span is marked as a date
- **THEN** a date chip with the same resolved value is shown in the preview

### Requirement: Field buttons

The quick-entry field SHALL offer buttons for Date, Time, Calendar, Kind, Repeat, and Reminder that set the corresponding field through a picker without relying on the parser. A button-set value SHALL take precedence over a typed clause for the same field, SHALL appear as that field's chip, and SHALL be removable from the chip, with the typed clause marked as overridden until then. Buttons SHALL show when their field has a value, and SHALL reset with the text after a successful submission.

#### Scenario: Set a field without typing

- **WHEN** the user types `Dentist`, picks tomorrow with the Date button, and picks 3:00 PM with the Time button
- **THEN** the preview shows date and time chips and submitting creates the entry at 15:00 tomorrow with the title Dentist

#### Scenario: Button overrides typed text

- **WHEN** the field contains `Dentist tomorrow` and the user picks next Friday with the Date button
- **THEN** the date chip shows next Friday, `tomorrow` stays marked but struck through, and submitting uses next Friday

#### Scenario: Remove an override

- **WHEN** the user removes the date chip after overriding `tomorrow`
- **THEN** the override is cleared and the date chip shows tomorrow again from the typed text

#### Scenario: Pickers reuse the editor's controls

- **WHEN** the user activates the Repeat or Reminder button
- **THEN** the same repeat and reminder menus as the entry editor open, anchored to the draft's resolved start

### Requirement: Symbol legend and suggestions

The quick-entry field SHALL show a compact legend of the typed symbols and keywords and the field each sets, through the field buttons' tooltips and a Help toggle beside them. While the user types `#` or `!`, the field SHALL offer matching suggestions (writable calendars for `#`, task and event for `!`) in a listbox at the caret word; Arrow keys SHALL move through them, Enter or Tab SHALL insert the highlighted suggestion with its symbol, and Escape SHALL dismiss them without clearing the field.

#### Scenario: Calendar suggestions

- **WHEN** the user types `Plan trip #wo` and calendars named Work and Work tasks exist
- **THEN** a listbox offers Work and Work tasks, and choosing Work tasks replaces `#wo` with `#"Work tasks"`

#### Scenario: Kind suggestions

- **WHEN** the user types `!`
- **THEN** a listbox offers task and event, and Enter inserts `!task`

#### Scenario: Legend

- **WHEN** the user activates the Help toggle
- **THEN** a legend lists each symbol or keyword with an example and the field it sets, and each field button's tooltip names its symbol

### Requirement: Calendar and kind clauses

The grammar SHALL recognise, case-insensitively, `#Name` as the writable calendar whose display name starts with Name, `#"Multi word"` for names with spaces, and `!task` or `!event` as the kind.

#### Scenario: Kind override

- **WHEN** the user submits `Team lunch fri noon !event` in a task view
- **THEN** an event, not a task, is created on Friday at 12:00

### Requirement: Date clauses

The grammar SHALL recognise `today`, `tomorrow`, `tmr`, weekday names and three-letter abbreviations, `next <weekday>`, `next week`, `in N days|weeks`, `on`-optional `Dec 12`, `12 Dec`, `12/12` (month first), `2026-12-12`, and `the Nth`. A bare weekday SHALL mean its next occurrence, including today only when the stated time is still ahead; a numeric or named date that has passed this year SHALL mean next year.

#### Scenario: Month-first numeric date

- **WHEN** the user submits `Taxes 4/15`
- **THEN** the entry is dated April 15 of the current year, or of next year if that date has passed

#### Scenario: Next weekday

- **WHEN** it is Wednesday and the user submits `Review next wed`
- **THEN** the entry is dated the Wednesday after the coming one

### Requirement: Time and duration clauses

The grammar SHALL recognise `at`-optional `3pm`, `3:30pm`, `15:00`, `noon`, and `midnight`, ranges `3-4pm`, `3pm to 4:30pm`, and `13:00-16:30`, and durations `for N min|m|minutes|h|hr|hours` including decimals such as `1.5h`. Times SHALL be resolved in the display time zone, and a time already past today without a date SHALL move to tomorrow.

#### Scenario: Past time rolls forward

- **WHEN** it is 16:00 and the user submits `Call bank 3pm`
- **THEN** the entry is scheduled at 15:00 tomorrow

#### Scenario: Duration sets the end

- **WHEN** the user submits `Focus 9am for 1.5h`
- **THEN** the entry runs 09:00–10:30

### Requirement: Repeat clauses

The grammar SHALL recognise `daily`, `weekly`, `monthly`, `yearly`, `every day|week|month|year`, `every N days|weeks|months|years`, `every <weekday>[, <weekday>…]`, and `every weekday`, mapped to the entry's repeat rule with the listed weekdays.

#### Scenario: Interval repeat

- **WHEN** the user submits `Water plants every 3 days`
- **THEN** the entry repeats daily with an interval of 3

### Requirement: Reminder clauses

The grammar SHALL recognise `remind (me)? N min|minutes|hours|days before` for any entry and `remind at <time>` for timed entries, where the reminder fires at that clock time on the entry's day when it precedes the start; without a reminder clause the existing default reminders apply. Date-only entries keep the app's all-day reminder time, so `remind at <time>` SHALL be left in the title for them.

#### Scenario: Reminder before a timed entry

- **WHEN** the user submits `Dentist tomorrow 3pm remind 1 hour before`
- **THEN** the entry carries a popup reminder 60 minutes before 15:00

#### Scenario: Reminder at a time on a timed entry

- **WHEN** the user submits `Flight fri 2pm remind at 8am`
- **THEN** the entry carries a popup reminder 360 minutes before the start

#### Scenario: Day reminder on a date-only task

- **WHEN** the user submits `Submit report fri remind 1 day before`
- **THEN** a date-only task due Friday is created with a reminder one day before, delivered at the all-day reminder time

### Requirement: Quick-add focus never magnifies the page

On touch devices the quick-add field SHALL render its text at no less than 16px so that focusing it, including from the narrow-screen add sheet in Safari or the iOS Home Screen app, never triggers browser focus magnification; the overlay that highlights recognised tokens SHALL keep the same metrics so highlights stay aligned.

#### Scenario: Focus quick add on a phone

- **WHEN** the user taps into the quick-add field at 390px wide with a coarse pointer
- **THEN** the field's computed font size is at least 16px, the visual viewport scale stays at 1, and the token highlights line up with the typed text

#### Scenario: Desktop unchanged

- **WHEN** the quick-add field is used with a fine pointer
- **THEN** its text size is unchanged from before
