# change-history Specification

## Purpose

Maintain reviewable release history from completed OpenSpec changes so contributors can archive work without losing or duplicating its release notes.

## Requirements

### Requirement: Unreleased changelog history
The project SHALL maintain `CHANGELOG.md` with an Unreleased section. Initial history SHALL include notes from existing archived proposals without fabricating past releases. Entries SHALL preserve breaking-change wording and identify the archived proposal with a relative link.

#### Scenario: Initialize history
- **WHEN** the changelog is first created for a repository with archived changes and no recorded releases
- **THEN** each existing archived change contributes one Unreleased entry and no historical release version or date is invented

#### Scenario: Preserve reviewable notes
- **WHEN** an archived proposal's What Changes section includes a breaking-change notice
- **THEN** its changelog entry retains that notice and links to the archived proposal

### Requirement: Archive command updates release notes
The supported archive command SHALL be `just archive <change-name>`. It SHALL preserve OpenSpec validation and normal spec synchronization, support explicit skip-specs archiving, and append the reviewed proposal's nonempty What Changes notes to Unreleased after archive completion. It SHALL neither commit nor push Git changes nor publish images.

#### Scenario: Archive a completed feature
- **WHEN** a contributor archives a valid completed change through the Just command
- **THEN** OpenSpec archives the change, synchronizes its spec deltas, and the changelog receives its notes without Git or image publication

#### Scenario: Archive without spec changes
- **WHEN** a contributor explicitly selects skip-specs for an eligible tooling or documentation change
- **THEN** the archive and changelog update complete without changing the main specifications

#### Scenario: Reject unusable note input
- **WHEN** the requested change lacks a nonempty What Changes section or the existing changelog is malformed
- **THEN** the command reports the problem before invoking archive or modifying the changelog

### Requirement: Exactly-once archive entries
The archive workflow SHALL identify entries by their archived change identity and SHALL avoid duplicates across Unreleased and released sections. Retrying a completed operation SHALL leave its existing entry unchanged. Ambiguous archive identities SHALL be reported rather than resolved by guessing.

#### Scenario: Retry after a successful archive
- **WHEN** the same completed archive operation is invoked again
- **THEN** the existing notes are not duplicated and OpenSpec archiving is not repeated

#### Scenario: Retry after the notes were released
- **WHEN** an archive retry refers to notes already included in a versioned changelog section
- **THEN** the released entry remains unchanged and no new Unreleased entry is added

### Requirement: Explicit partial-archive recovery
Archive and changelog failures SHALL produce a non-success result identifying the completed and incomplete work. A failed OpenSpec archive SHALL not produce notes claiming completion. If archive completes but changelog persistence fails, the workflow SHALL preserve enough information to finish that note update on retry without archiving again or damaging existing history.

#### Scenario: OpenSpec rejects the archive
- **WHEN** OpenSpec validation or archiving fails before archive completion
- **THEN** the command reports the archive failure and does not append completion notes

#### Scenario: Changelog write fails after archive
- **WHEN** OpenSpec completes archiving but changelog persistence fails
- **THEN** the command reports that archiving completed while notes remain pending, and a retry completes only the pending changelog update
