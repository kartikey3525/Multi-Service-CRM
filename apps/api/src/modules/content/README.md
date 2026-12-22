# Content module

## Purpose

Learning lessons, quizzes, marketing kit, and announcements.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Only published content is visible to its configured audience.

## Tests that protect this module

Audience visibility and learning progress.

M9-05 adds a bounded Mongo-backed text-lesson slice: content managers can
create/list lessons and partners can read published lessons. Drafts remain
private; video, files, quizzes, notifications and marketing-kit CRUD remain
out of scope.
