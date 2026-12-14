---
type: feature
---
# Users edit saved wins from the Timeline

## Why

Users can correct a reflection, change its category, or update its location from
the Timeline while keeping the original win and its photo.

## Where it lives

- `apps/web/components/Timeline.tsx` adds Edit beside Delete on each win.
- `apps/web/components/WinsScreen.tsx` connects the dialog to the Timeline.
  The dialog reuses the Log a Win form's field validation and location controls.
- `apps/web/app/api/wins/[id]/route.ts` handles `PATCH /api/wins/:id`.
- `packages/domain/src/index.ts` validates and updates the owner's win.
- The [Map](../map/map.md) reads the updated win through the existing wins list.

## Behavior

- Edit opens a dialog prefilled with the win's reflection, category, and optional
  saved location. Users can keep the saved location, replace it with their
  current location, or remove it. If the browser cannot get a new location,
  the dialog keeps the previous selection and explains the error.
- Cancel and Escape discard the draft. While a save is pending, the form submits
  once and shows its saving state. On failure it preserves the draft and shows
  an accessible error. On success it announces “Win updated.”
- The API accepts the reflection, category, and an explicit location pair.
  Both coordinates are numbers in the normal ranges or both are null to remove
  the location. A text-only win has a trimmed reflection of 1–500 characters.
  A [voice win](voice-logging.md) can have an empty written caption. The category
  uses the existing set. Malformed JSON and invalid values return structured 400
  errors.
- The API uses verified session identity and the existing mutation origin check.
  A signed-out request returns 401. A rejected origin returns 403. A foreign,
  deleted, or unknown win returns the same 404 on an otherwise valid request.
  Only the poster edits a [shared win](collaboration.md); a collaborator gets
  the same 404 and sees no Edit button.
- The API atomically updates the editable fields on the owner-scoped row and
  returns 200 with the public win. The original ID, creation date, and photo
  still belong to that row. Changes are visible on the Timeline with its
  current filter and on the Map when opened again.
- Focus enters the edit dialog, stays within it while open, and returns to the
  Edit button after it closes. When the active filter removes the edited card,
  focus moves to the Timeline region.

## Examples

| State or input | Behavior |
|---|---|
| Fix a typo on a win with a photo | The original card shows the corrected reflection and the same photo and date |
| Change a Fitness win to Personal with the Fitness filter active | The card leaves the filtered list, and appears under Personal |
| Add, replace, or remove the location | The dot appears, moves, or disappears the next time Map opens |
| Submit one coordinate or a blank reflection | The edit is rejected and the original win remains visible |
| Send a valid edit for someone else's win | The API returns 404 and the original win is untouched |
| The save fails after the dialog opens | The dialog keeps the draft and re-enables Save |

## Verify

Run `pnpm test`, `pnpm test:integration`, `pnpm typecheck`, and `pnpm build`.
Test that a valid edit updates the original record and preserves its photo and
creation date. Cover missing and foreign wins, missing sessions, bad origins,
malformed input, and both placing and clearing a location.

With the keyboard, open Edit, correct a reflection, change its category, and
confirm the visible focus and success announcement. Change a located win's
coordinates through the existing location control and open Map. Then remove its
location and confirm it no longer appears on the map. With a failed save, verify
the dialog keeps the draft and offers another attempt.

## Constraints & decisions

- The existing Win model has all the needed fields. The operation updates them
  in one owner-scoped write and uses the existing response shape.
- Timeline ordering continues to use the original creation date. The active
  category filter applies to the new category as soon as the edit succeeds.
- The location controls use browser geolocation, as in the Log a Win form.

## Out of scope

Photo replacement and removal, editing from the Map, address search, and edit
history.
