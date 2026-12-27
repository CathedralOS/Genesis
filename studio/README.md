# Genesis V1 and V2 project and worker protocol

The CLI and live editor share the same project reader. Commands print text. No generation or billing service runs inside the editor.

```sh
genesis_project() { node studio/cli.js "$@"; }
project=build/library/afterlight.genesis
genesis_project library "$project"
genesis_project takes "$project" mara
genesis_project inspect "$project" b0
genesis_project plan "$project" pick mara mara3
```

## Start with assets

```sh
genesis_project init film.genesis "Field study"
genesis_project import film.genesis face 120 profile.png alternative.jpg
genesis_project import film.genesis lines 72 narration.wav
genesis_project plan film.genesis folder cast - Characters -- organize set face cast
```

V2 import creates a set or adds to it. A timeline is optional. Each media file gets a fresh name beside the manifest. Its stem becomes a label, and virtual collections do not move files. CLI frame counts are supplied by the caller. Browser imports measure recordings and movies. Treat managed files as immutable. Replace or import a new revision since changing bytes in place bypasses invalidation.

## Plan and commit

Read the revision from the first line of a plan. Apply the same operations with that revision. The CLI and live editor serialize writes through a short-lived sibling lock and atomically rename the updated file. The browser checks for external changes every 1.4 seconds while idle, refuses stale edits, and clears local undo history on external changes.

```sh
genesis_project apply "$project" REVISION pick mara mara3
genesis_project plan "$project" pick s3 a2
genesis_project plan "$project" fork b0 alt "Alternate" -- pin alt 3 a1 -- time alt 3 "hold trim 0..144"
genesis_project plan "$project" mark mara mara4 prune
genesis_project plan "$project" archive alt
```

Picks travel to every `*` placement of the set and any recipe that names `@set`. Pinning fixes variant identity. Replacing that variant's bytes still changes its uses. Import a new alternative instead to keep both results. A pick or pinned reference must be changed before the referenced variant can be trashed.

## External generation

**Create from this** downloads a readable batch brief. Give the worker access to the referenced project files and the brief. To return finished files to their destination set, use the following command. The output count can be smaller than requested. The receipt rejects outdated references.

```sh
genesis_project return "$project" variants.brief 120 results/*.png
```

The same flow is available from a shell. An example with 18 continuations at 35 cents each yields a $6.30 estimate.

```sh
genesis_project quote "$project" 18 35 'mara1,@s2' 'Continue across the ridge'
genesis_project deliver "$project" continuation 120 35 'mara1,@s2' RECEIPT 'Continue across the ridge' results/*.webm
```

A receipt identifies instructions and resolved input versions. It grants no spending authority. Use a bare media ID for a fixed take and `@set` for the shared pick. To create alternatives to the source within the same set, reference its current media ID. Dependency cycles are rejected.

## Regeneration

```sh
genesis_project plan "$project"
genesis_project replace "$project" report1 96 revised.webm RECEIPT
genesis_project plan "$project"
```

Refresh the plan after each delivery. Ready items have current inputs. Blocked items need upstream results first. Replace checks the receipt before accepting a derived result. A source replacement needs no receipt. To preview a replacement without copying files, run `plan FILE replace mara1 120 proposed.png`. The estimate includes all stale results reachable from active placements and V2 set picks. Shared work is counted once.

## Compositions

```sh
genesis_project plan film.genesis composition main "Main cut" -- append main face -- layer main speech A1 12 lines '*' 85 50 50 100 follow
```

V1 cut indices start at one. Use `pin BRANCH INDEX MEDIA`, `time BRANCH INDEX RULE`, `move BRANCH INDEX TO`, and `remove BRANCH INDEX`. A fork snapshots all placements. To add or replace a layer, supply the branch ID, layer ID, V2–V9 or A1–A9, start frame, set, pin, level, x, y, scale and timing rule. Position, opacity or gain, and scale are percentages. The layer ID is stable inside a branch. Use `unlayer BRANCH ID` to remove one.

| Rule | Longer input | Shorter input |
| --- | --- | --- |
| `follow` | Extend the layer or ripple V1 | Shorten the layer or ripple V1 |
| `hold trim 0..144` | Clip to 144 frames | Freeze last picture or pad sound with silence |
| `trim 24..96` | Use frames 24 through 95 | Flag a conflict if the range is unavailable |

Missing first frames conflict even for held slots. Resolve conflicts before video export. Stale results can still be viewed.

## File format

UTF-8 with one record per line. Trailing names and instructions can contain spaces. IDs match `[A-Za-z][A-Za-z0-9_-]{0,63}`.

```text
genesis 2 24 Field study
media face1 120 profile.png
media face2 120 other.jpg
folder cast - Characters
set face cast face1 Appearance
variant face face1 open Profile
variant face face2 open Portrait
```

Recipe records contain output ID, estimated cents, comma-separated references, receipt and instructions. [JavaScript](project.js) handles the manifest and dependency graph. The [Omega Wire codec](../tools/wire-text/placement.omg) serializes and validates placement policies, and the [Omega clock](../tools/wire-text/main.omg) resolves frame ranges in batches. The live server binds only to loopback. V1 projects retain legacy shot records until an edit requires V2. Migration maps the old optional keep mark to open. The shared pick and pruned states are preserved.
