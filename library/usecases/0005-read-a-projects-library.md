---
status: built
actor: Casper
date: 2026-11-29
feature: BOB-212
---
# Read a project's library

## Goal

Casper reads how a project is meant to work (its overview, architecture, data model, decisions, use cases, UX
cards and glossary) in one place, the same for every project, without opening the repo.

## Preconditions

- The project's repo has `library/` on main, written to the standard (`architecture/library-standard.md`).

## Main scenario

1. The project's supervisor reads `library/` from main and sends the files that changed, and their index.
2. Casper opens the project's menu and picks Library.
3. The dashboard shows the seven sections in order, with each owner's name.
4. He opens a section: the text sections as pages and cards, the architecture as zoomable C4 views, the data model
   as Liam ERD.

## Extensions

- 1a. A file breaks the standard: it is listed under problems, with its line.
- 3a. A section isn't written: it shows "not written yet", and who writes it.
- 4a. Main moved since the last sync: the page says how old what it shows is.

## Acceptance

- Given a commit to `library/` on main, when the supervisor next syncs, then the page shows it.
- Given a library with no problems, when Casper opens each section, then every section draws, at 1280 and at
  390 px wide.
