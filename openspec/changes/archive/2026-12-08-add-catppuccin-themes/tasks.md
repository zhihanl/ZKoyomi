# Tasks

## 1. Theme preference and resolution

- [x] 1.1 Extend the `theme` preference union and validation with the four Catppuccin values via a single exported themes list, add `resolveTheme` and `isDarkTheme` helpers; verify with focused unit tests that legacy values load unchanged, unknown themes are rejected, and System resolves by operating-system scheme.
- [x] 1.2 Replace the effective light/dark derivation in `AppShell` with the resolved theme, set `data-theme` to the resolved value reactively, and thread the resolved theme through `CalendarSidebar` and `SidebarActions`; verify with `just check` and that an OS scheme change in System mode still switches themes in the browser test.

## 2. Catppuccin stylesheet and token consistency

- [x] 2.1 Add `:root[data-theme]` token blocks for Latte, Frappé, Macchiato, and Mocha in `app.css` with the mapping in design.md, `color-scheme`, and an attribution comment; verify in a browser test that selecting each flavour changes the body canvas colour to that flavour's mantle and keeps dark flavours' native controls in the dark colour scheme.
- [x] 2.2 Replace hard-coded accent and error hex values in `AppShell`, `EntryPanel`, `SettingsPanel`, `SourcesSettings`, `TaskSyncSettings`, and `RepeatMenu` with `--accent`/`--danger` tokens; verify by searching the components for remaining six-digit hex values (only the Google brand colour remains) and by visual review of a preference error under Mocha.

## 3. Settings control

- [x] 3.1 Extend the Theme select in `SettingsPanel` with the four Catppuccin options driven by the shared themes list; verify with a focused browser test that selecting Catppuccin Mocha applies immediately, survives reload, and an explicit flavour overrides the emulated operating-system scheme.
- [x] 3.2 Update `docs/user-guide.md` General preferences and theme text, including Catppuccin attribution; verify the documented options match the select.

## 4. Shared colour palette

- [x] 4.1 Extend the palette to fourteen swatches with one value per resolved theme, keeping existing IDs and adding `rosewater`, `flamingo`, `maroon`, `sky`, `sapphire`, and `lavender` in Catppuccin spectrum order; verify with unit tests that every swatch has a value for every theme, legacy `orange`/`purple` overrides still validate and present, and new IDs are accepted by presentation validation and mutation.
- [x] 4.2 Render the fourteen swatches in the picker using the resolved theme; verify with a browser test that the picker lists fourteen named swatches, that a Lavender choice applies to dots and grid entries, and that switching to a Catppuccin flavour changes an overridden calendar's colour without changing its selected swatch.
- [x] 4.3 Update `docs/user-guide.md` colour picker text for the extended palette; verify the swatch names match the implementation.

## 5. Integration verification

- [x] 5.1 Format changed files with `just format`, run `just check` and focused `just test` selectors for preferences and presentation, run the settings, theme, and sidebar browser specs with `just test-e2e`, and validate the change with `openspec validate add-catppuccin-themes`; resolve regressions caused by this change.

## 6. Theme cascade regression

- [x] 6.1 Prevent the operating-system dark fallback from overriding explicit theme tokens; verify every Catppuccin flavour's canvas and calendar current-time line/dot under both OS schemes, and task surfaces and overdue labels/badges under a dark OS with focused browser tests.

## Workflow follow-up

- Archive the change with `just archive add-catppuccin-themes` after review.
