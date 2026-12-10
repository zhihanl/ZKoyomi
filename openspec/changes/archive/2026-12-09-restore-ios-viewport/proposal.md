## Why

The mobile overhaul in v0.9.0 opted out of Safari's automatic safe-area layout and enabled the translucent Home Screen status bar. The bottom gap persists after v0.9.1's CSS fix; the new viewport settings match a documented iOS WebKit failure that can reserve an unreachable strip at the bottom of the display.

## What Changes

- Restore Safari's system-managed safe areas and the default Home Screen status bar to avoid the iOS viewport gap.
- Keep the readable two-row mobile toolbar, calendar pinch zoom, live document theme colour, and standalone installation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-theming`: Leave iOS Home Screen status bar placement and styling to the system instead of painting under it.
- `calendar-view`: Fill the viewport available to the page without drawing under system chrome.

## Impact

Document metadata, mobile browser regression tests, and the user guide. No changes to data, APIs, or dependencies.
