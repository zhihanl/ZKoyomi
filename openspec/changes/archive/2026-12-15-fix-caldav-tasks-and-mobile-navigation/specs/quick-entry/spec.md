## ADDED Requirements

### Requirement: Quick-add focus never magnifies the page

On touch devices the quick-add field SHALL render its text at no less than 16px so that focusing it, including from the narrow-screen add sheet in Safari or the iOS Home Screen app, never triggers browser focus magnification; the overlay that highlights recognised tokens SHALL keep the same metrics so highlights stay aligned.

#### Scenario: Focus quick add on a phone

- **WHEN** the user taps into the quick-add field at 390px wide with a coarse pointer
- **THEN** the field's computed font size is at least 16px, the visual viewport scale stays at 1, and the token highlights line up with the typed text

#### Scenario: Desktop unchanged

- **WHEN** the quick-add field is used with a fine pointer
- **THEN** its text size is unchanged from before
