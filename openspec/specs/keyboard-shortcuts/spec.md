# keyboard-shortcuts Specification

## Purpose

TBD - created by archiving change add-keyboard-shortcut-settings. Update Purpose after archive.

## Requirements

### Requirement: Central shortcut table

The system SHALL define every application keyboard shortcut in one table (identifier, label, description, group, applicable views, default key) and SHALL resolve key presses through it. Defaults: Today `T`, Previous `←`, Next `→`, Day `D`, 3-day `3`, Week `W`, Create entry `C`, Quick add `Q`, Search `/`, Toggle time zones `Z`, Toggle sidebar `S`. Shortcuts SHALL stay inactive while typing in a field or while Settings, Search, or a dialog is open.

#### Scenario: Quick add from the calendar

- **WHEN** the user presses Q with the calendar grid shown and no field focused
- **THEN** the add sheet opens with focus in its quick-entry field

#### Scenario: Quick add in a task view

- **WHEN** the user presses Q in a task view that offers quick add
- **THEN** the quick-add field receives focus

#### Scenario: Modifiers must match

- **WHEN** the user presses Ctrl+T
- **THEN** Today is not triggered and the browser keeps the key

### Requirement: Rebindable shortcuts

Each shortcut SHALL be rebindable to a different key or key combination, SHALL be clearable so no key triggers it, and SHALL be resettable to its default individually or all at once. A binding already used by another shortcut, or a reserved key (Escape, Tab, Enter, Backspace, Delete), SHALL be refused with a message naming the reason. Bindings SHALL be saved in the browser, SHALL apply immediately, and invalid saved data SHALL fall back to the defaults.

#### Scenario: Rebind Today

- **WHEN** the user changes Today to Shift+N and returns to the calendar
- **THEN** Shift+N goes to today, T does nothing, and the change persists after a reload

#### Scenario: Conflicting key refused

- **WHEN** the user tries to bind Today to `/`
- **THEN** the binding is refused with a message that `/` is used by Search and Today keeps its key

#### Scenario: Reset all

- **WHEN** the user activates Reset all after customising bindings
- **THEN** every shortcut returns to its default

### Requirement: Shortcuts settings page

Settings SHALL offer a Shortcuts section that lists every shortcut grouped by purpose with its current key, a Change control, a Reset control for customised shortcuts, Reset all, and a read-only list of fixed keys (Escape, Delete, Enter, arrows in menus) that cannot be rebound. While waiting for a key the control SHALL say so, Escape SHALL cancel without closing Settings, and Backspace or Delete SHALL clear the binding.

#### Scenario: List shortcuts

- **WHEN** the user opens Settings > Shortcuts
- **THEN** every shortcut from the table appears with its default key, and Escape is listed among the fixed keys

#### Scenario: Cancel a change

- **WHEN** the user activates Change and presses Escape
- **THEN** the shortcut keeps its key and Settings stays open
