## MODIFIED Requirements

### Requirement: Theme-aware colour picker

Change colour SHALL open a picker of fourteen named swatches (Rosewater, Flamingo, Pink, Purple, Red, Maroon, Orange, Yellow, Green, Teal, Sky, Sapphire, Blue, Lavender), each with a value for every theme, shown using the active theme's values. The current choice SHALL be marked visually and accessibly. Selecting a swatch SHALL save a shared semantic choice applied throughout calendar-coloured UI without modifying provider data. Choices saved before the palette was extended SHALL remain valid.

#### Scenario: Select a swatch

- **WHEN** the user opens Change colour and selects a swatch
- **THEN** that choice is saved, marked as selected, and applied to the calendar's dots, grid entries, and task colours

#### Scenario: Select a Catppuccin-only accent

- **WHEN** the user selects Lavender while a Catppuccin flavour is active
- **THEN** the calendar uses that flavour's lavender
- **AND** a browser using the ZKoyomi theme renders the same saved choice with the ZKoyomi lavender equivalent

#### Scenario: Change effective theme

- **WHEN** the active theme changes, including an operating-system change in System mode or selecting a Catppuccin flavour
- **THEN** picker swatches and overridden calendar colours use the new theme's values while retaining the same selected semantic choice
- **AND** browsers with different themes can render different values for the same shared choice

#### Scenario: Existing saved choice

- **WHEN** a calendar was given the Orange or Purple swatch before Catppuccin support
- **THEN** it remains selected under the same name and renders as Peach or Mauve under Catppuccin flavours

#### Scenario: Inherited provider colour

- **WHEN** a calendar has no colour override
- **THEN** it retains its provider colour and the picker marks Use provider colour selected without falsely marking a palette swatch selected

#### Scenario: Restore provider colour

- **WHEN** the user chooses Use provider colour after selecting a palette override
- **THEN** the shared colour override is removed and calendar-coloured UI follows the provider colour again
- **AND** custom names, visibility, and organisation are preserved
- **AND** a failed save reports an error and retains the previously committed colour
