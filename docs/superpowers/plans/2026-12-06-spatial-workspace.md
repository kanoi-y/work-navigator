# Spatial Workspace Implementation Plan

> Implement in the local checkout. Verify both snapshot versions and the existing Sites export.

**Goal** Deliver v0.3 as a single read-only spatial map with a separate, persistent layout.

**Architecture** Keep the v0.2 ranking contract and render a spatial model derived from validated data. Use deterministic placement, pure camera geometry and an offline SVG/DOM viewer.

**Spec** `skills/work-navigator/references/spatial-workspace.md`

## Work and verification

- Derive valid active and recommended actions separately. Exercise stale collection, unresolved dependencies, strongly connected components and an urgent recommendation during active work.
- Implement versioned layout with stable IDs, nested coordinates and orthogonal dependency paths. Exercise additions, missing entities, milestone changes, collision detection and corrupt layout recovery.
- Extend the CLI with initial views, verified completion transitions and a validated layout/camera import. Exercise both snapshot versions, regeneration, failed completion and the existing Sites boundary.
- Add camera geometry and SVG interaction with DOM detail panels. Check pointer-centered zoom, hysteresis, keyboard, touch, browsing versus active, motion preference, cross-project travel and mobile.
- Verify packet metadata against the current snapshot. Isolate static packet content and omit local paths and packet bodies from Sites. Exercise stale revisions, file boundaries and isolation.
