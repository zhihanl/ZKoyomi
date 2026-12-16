## ADDED Requirements

### Requirement: Startup screen preference

General SHALL offer a Startup screen control with Calendar, Inbox, Today, and Tomorrow, defaulting to Calendar. The choice SHALL persist per browser alongside the other general preferences, SHALL apply the next time the app is opened, and SHALL NOT change the Default calendar view, which continues to decide the grid layout once the calendar is shown. Saved preferences without the key SHALL behave as Calendar without reporting an error.

#### Scenario: Choose Today

- **WHEN** the user selects Today as the Startup screen and later reopens the app
- **THEN** the Today task view is shown first and the control still shows Today

#### Scenario: Preferences saved before the control existed

- **WHEN** saved General preferences have no startup screen
- **THEN** the app opens on the calendar and the control shows Calendar without a preference error

#### Scenario: Invalid saved value

- **WHEN** the saved startup screen is not one of the four options
- **THEN** the preferences are reported invalid like any other malformed general preference

### Requirement: Debugging preferences

General SHALL end with a Debugging group containing a Show raw entry data checkbox, off by default, explaining that it adds a Raw data section to the entry editor with the provider's stored iCalendar or event JSON. The setting SHALL persist per browser and SHALL take effect immediately in any open editor.

#### Scenario: Turn on raw entry data

- **WHEN** the user ticks Show raw entry data and opens an existing entry
- **THEN** the editor offers the Raw data disclosure

#### Scenario: Default off

- **WHEN** preferences have never been changed or predate the setting
- **THEN** the checkbox is unticked and editors show no Raw data disclosure
