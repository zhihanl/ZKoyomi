## ADDED Requirements

### Requirement: All-day Ends is the last covered day

In the entry editor the Ends field of an all-day entry SHALL show and accept the last day the entry covers: Starts and Ends on the same date denote one day and each later Ends date adds one day. The field SHALL NOT be labelled exclusive. Stored and exchanged values (CalDAV, Google, the API) SHALL keep their exclusive end dates; only the editor converts. An all-day Ends earlier than Starts SHALL be reported as "End date must be on or after start date." and SHALL NOT be saved.

#### Scenario: One-day all-day entry

- **WHEN** the user creates an all-day entry with Starts and Ends both on the 14th
- **THEN** it is saved with an exclusive end of the 15th, its bar covers only the 14th column in the all-day row, and reopening it shows Starts and Ends both as the 14th

#### Scenario: Two-day all-day entry

- **WHEN** the user creates an all-day entry with Starts on the 14th and Ends on the 15th
- **THEN** its bar spans the 14th and 15th columns and reopening it shows Ends as the 15th

#### Scenario: Existing all-day entry opens with its last day

- **WHEN** the editor opens an all-day entry stored with `DTSTART` 2026-12-14 and `DTEND` 2026-12-16
- **THEN** Starts shows 2026-12-14 and Ends shows 2026-12-15

#### Scenario: New all-day draft

- **WHEN** the user opens a new all-day draft from the all-day row, by dragging across it, or by clearing and re-entering a task's start while All day is on
- **THEN** Ends equals Starts for a single-day draft, or the last dragged day for a dragged range, and the ghost bar covers exactly those days

#### Scenario: Timed entry becomes all-day

- **WHEN** the user turns on All day for a timed entry running from the 14th 15:00 to the 16th 00:00 in the display zone
- **THEN** Starts becomes the 14th and Ends becomes the 15th, the last date the timed entry touched

#### Scenario: Ends before Starts

- **WHEN** an all-day draft has Ends on the 13th and Starts on the 14th and the user saves
- **THEN** the editor shows "End date must be on or after start date." and nothing is sent

## MODIFIED Requirements

### Requirement: Start edits keep the duration

When the user changes an entry's start in the editor, the end SHALL move by the same amount so the entry keeps its duration: a timed entry keeps its length in minutes and an all-day entry keeps its number of covered days, counted inclusively from Starts to Ends. Editing the end SHALL change only the end. If the previous start or end is empty or invalid, a new start SHALL set the end to the default duration (the snap step, at least 30 minutes, or the same day for all-day entries).

#### Scenario: Move a timed entry

- **WHEN** an entry runs 09:00–10:30 and the user changes Starts to 14:00
- **THEN** Ends becomes 15:30 on the same day

#### Scenario: Move a multi-day all-day entry

- **WHEN** an all-day entry shows Starts on the 14th and Ends on the 16th and the user changes Starts to the 20th
- **THEN** Ends becomes the 22nd so it still covers three days

#### Scenario: Move a one-day all-day entry

- **WHEN** an all-day entry shows the same date in Starts and Ends and the user changes Starts
- **THEN** Ends becomes the new start date

#### Scenario: Change only the end

- **WHEN** the user changes Ends
- **THEN** Starts is unchanged and the new duration is kept by later start edits

#### Scenario: Start after an empty schedule

- **WHEN** an undated task has empty Starts and Ends and the user enters a start
- **THEN** Ends is filled with the default duration after the new start, which for an all-day task is the same date as Starts
