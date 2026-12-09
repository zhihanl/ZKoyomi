# Proposal

## Why

ZKoyomi only offers its built-in light and dark appearance, while many self-hosters theme their whole desktop with Catppuccin and want their calendar to match. The current eight-swatch calendar palette also cannot express Catppuccin's accent set, so a matching theme would still produce mismatched calendar colours.

## What Changes

- Add the four Catppuccin flavours (Latte, Frappé, Macchiato, Mocha) as selectable themes that restyle every surface, text, border, accent, and error colour in the app.
- Extend the single **Theme** select in Settings → General from System/Light/Dark to also offer Catppuccin Latte, Catppuccin Frappé, Catppuccin Macchiato, and Catppuccin Mocha. Existing saved themes keep working; System continues to switch between the ZKoyomi light and dark themes.
- Extend the shared calendar colour palette from 8 to 14 named swatches matching Catppuccin's accents (adding Rosewater, Flamingo, Maroon, Sky, Sapphire, and Lavender). Every swatch has a value for each theme, so a shared choice renders correctly in browsers using different themes, and existing saved choices keep working unchanged.
- Replace remaining hard-coded accent and error colours in components with theme tokens so Catppuccin applies consistently.

Out of scope: an operating-system-following Catppuccin option (Latte/dark flavour auto-switch), user-defined custom themes, per-calendar arbitrary hex colours, changing provider-side calendar colours, and additional third-party palettes.

## Capabilities

### New Capabilities

- `app-theming`: Resolution of the active theme from the saved Theme preference and operating-system scheme, and its application to the whole interface, including native control colour scheme and consistent use of theme tokens.

### Modified Capabilities

- `calendar-settings`: The General Theme control offers the four Catppuccin flavours in addition to System/Light/Dark, with validation and per-browser persistence.
- `calendar-sidebar`: The theme-aware colour picker offers 14 named swatches whose values follow the active theme, including Catppuccin flavours, while preserving existing saved choices.

## Impact

- Client preferences model and validation (`src/lib/calendar/preferences.ts`), theme stylesheet (`src/app.css`), theme resolution and application in `AppShell.svelte`, Settings General controls (`SettingsPanel.svelte`), shared palette and swatch rendering (`src/lib/calendar/presentation.ts`, `SidebarActions.svelte`), and components with hard-coded colours.
- Persisted `zkoyomi.general` browser preferences accept four additional theme values; existing values remain valid. The shared calendar presentation file format is unchanged and gains new valid colour IDs.
- Unit tests for preferences and presentation, browser tests for settings, theme, and sidebar colour picking, and the user guide.
- No new runtime dependencies: Catppuccin palette values (MIT licensed) are embedded with attribution.
