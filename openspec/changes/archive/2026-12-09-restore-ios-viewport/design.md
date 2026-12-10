## Context

Before v0.9.0 the app used Safari's automatic viewport fitting and ordinary status bar. The mobile overhaul added `viewport-fit=cover` and the iOS `black-translucent` status bar. [WebKit bug 313800](https://bugs.webkit.org/show_bug.cgi?id=313800) describes a matching bottom band outside the page's viewport when both are set. The v0.9.1 fix made the calendar fill the viewport it receives, but kept both opt-ins.

## Goals / Non-Goals

Make the calendar fill the space iOS makes available with browser-managed safe areas, without blurring toolbar controls behind system chrome. Keep the v0.9.1 toolbar, timed-grid gestures, install metadata, and theme updates. Do not override Safari's address bar or the system status bar.

## Decisions

- Restore the pre-v0.9.0 viewport tag and remove the translucent status-bar opt-in from the initial HTML. CSS sizing alone cannot recover pixels outside the browser viewport; avoid guessed heights, device detection, and post-load viewport changes.
- Keep the themed root canvas and existing inset rules so any space exposed by the browser uses the theme and browser-reported insets remain respected. Do not change the manifest or reminder worker.
- Test the document metadata and mobile layout in WebKit, Firefox, and Chromium. Desktop browser automation cannot prove the native Safari/PWA chrome geometry.

## Risks / Trade-offs

- The Home Screen status bar is system-managed and need not match the app theme exactly.
- Verify the bottom edge on a physical iPhone in both Safari and a Home Screen install after deployment; automated tests cannot recreate a viewport truncated by the iOS app shell.
