# Calendar View Delta

## ADDED Requirements

### Requirement: Application page title
The calendar page SHALL use `ZKoyomi` as its browser page and tab title.

#### Scenario: Navigate the calendar
- **WHEN** the user changes the visible date range or calendar view
- **THEN** the browser page title remains exactly `ZKoyomi` and the visible date heading reflects the selected range

### Requirement: Collapsible application sidebar
The system SHALL display a sidebar extending to the top of the desktop application, containing the ZKoyomi home link, with the toolbar and calendar beside it. One toolbar toggle immediately before the date heading SHALL hide or reopen the sidebar and expose its expanded state accessibly.

#### Scenario: Expanded desktop layout
- **WHEN** the calendar opens at desktop width
- **THEN** the sidebar is expanded, the ZKoyomi home link is in the sidebar, and the toolbar and grid begin beside it
- **AND** the sidebar toggle is immediately to the left of the date heading

#### Scenario: Collapse and reopen on desktop
- **WHEN** the user activates the sidebar toggle to collapse the sidebar
- **THEN** the sidebar is hidden, the calendar gains the available width, and the same toggle remains available before the date heading
- **AND** activating the toggle again restores the sidebar without changing the displayed date, calendar view, or visibility selections

#### Scenario: Accessible toggle
- **WHEN** the sidebar is opened or closed
- **THEN** the toggle's accessible name and expanded state communicate its action and current state
- **AND** the toggle is operable by keyboard and has visible focus

### Requirement: Narrow-screen sidebar drawer
On narrow screens the system SHALL offer the sidebar as an overlay drawer, initially closed, using the same toolbar toggle. The toggle SHALL remain visible and operable while the drawer is open.

#### Scenario: Open and close the drawer
- **WHEN** the user activates the sidebar toggle at narrow width
- **THEN** the drawer opens over the calendar without forcing horizontal page overflow
- **AND** the same toggle closes it and the toolbar controls remain usable

#### Scenario: Dismiss the drawer by keyboard
- **WHEN** the drawer is open and the user presses Escape
- **THEN** the drawer closes and focus returns to the sidebar toggle

#### Scenario: Use calendar visibility in the drawer
- **WHEN** the user opens the drawer and changes a calendar visibility control
- **THEN** the existing calendar visibility behavior applies and the drawer can still be closed

### Requirement: Placeholder application view control
The sidebar SHALL replace Create with a joined control labelled Calendar and Tasks. Calendar SHALL be identified as the current view, and both segments SHALL be presented as unavailable placeholders without switching views or creating entries.

#### Scenario: Sidebar navigation placeholders
- **WHEN** the sidebar is visible
- **THEN** Calendar and Tasks appear together with Calendar identified as current and the unavailable state exposed accessibly
- **AND** there is no separate Calendars heading or sidebar Create button

#### Scenario: Placeholder activation
- **WHEN** the user attempts to activate either placeholder
- **THEN** the current calendar view and its state remain unchanged and no entry editor opens or provider write occurs

### Requirement: Creation without the sidebar Create button
The system SHALL retain timed and all-day grid creation and the C keyboard shortcut after the sidebar Create button is removed.

#### Scenario: Create from the calendar grid
- **WHEN** the user clicks or drags a valid creation area in the grid or all-day row
- **THEN** the appropriate draft and entry editor open using existing creation rules

#### Scenario: Create by keyboard
- **WHEN** the user presses C outside an input or dialog while the calendar is active
- **THEN** a default timed draft and entry editor open using the existing keyboard creation rules

### Requirement: Consistent toolbar and sidebar control styling
All calendar toolbar buttons and the sidebar Calendar/Tasks control SHALL share the reference Today control's rounded-box treatment, themed surface, border, typography, and interaction states. The view dropdown SHALL use the same visual treatment. This styling SHALL NOT restyle buttons inside the editor or settings dialogs.

#### Scenario: Shared toolbar and sidebar styling
- **WHEN** the calendar toolbar and sidebar view control are visible
- **THEN** navigation, Today, Settings, the view dropdown, sidebar toggle, and Calendar/Tasks control have consistent surfaces, borders, text styling, and corner treatment
- **AND** date navigation and the sidebar view control remain joined while standalone controls have individually rounded corners

#### Scenario: Control states and themes
- **WHEN** the user hovers, focuses, or encounters a disabled calendar toolbar or sidebar view control in either theme
- **THEN** its state is clearly distinguishable with consistent themed styling and visible keyboard focus where applicable
- **AND** the styling change does not alter editor or settings dialog buttons

## REMOVED Requirements

### Requirement: Consistent calendar control styling
**Reason**: The sidebar Create button is replaced by the Calendar/Tasks placeholder control.
**Migration**: Follow the consistent toolbar and sidebar control styling requirement.

### Requirement: Consistent Create button shape
**Reason**: The sidebar Create button is replaced by the Calendar/Tasks placeholder control.
**Migration**: Create entries using the calendar grid or the C keyboard shortcut.
