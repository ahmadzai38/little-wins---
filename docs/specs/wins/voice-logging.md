---
type: feature
---
# Users save a voice recording with a win

## Why

Users can capture a moment in their own voice and listen to it later. A voice
recording can be the whole reflection or accompany a short written reflection.

## Where it lives

- `apps/web/components/LogWinDialog.tsx` offers recording inside
  [Log a win](create.md#log-a-win-dialog).
- The existing wins creation API accepts a recording with the form details.
  `GET /api/wins/:id/audio` serves the audio to the win's owner and to friends
  who accepted a [collaboration](collaboration.md) on it.
- `packages/domain` validates voice wins and scopes their reads and writes.
  `packages/services` stores audio in the private Azure attachments container.
- `apps/web/components/Timeline.tsx` plays recordings on saved win cards.

## Behavior

- **Record voice** requests microphone access only when pressed. While the
  microphone is active, the form shows a timer and a **Stop recording** button.
  The recorder stops at 60 seconds. The controls have visible keyboard focus,
  and a status message announces recording, completion, or failure.
- Once stopped, the clip appears in an inline player. Users can play it or
  remove it and record again. They can also press **Save win** immediately.
  Cancel, Escape, and closing the page discard the unsaved clip and release
  the microphone. An old recording or a late permission response cannot
  populate a new draft.
- A category and at least one reflection are required. The reflection can be
  a voice clip, written text of 1–500 characters, or both. Photo and location
  stay optional. The existing typed creation flow still works on browsers
  without recording support or when microphone access is denied.
- The app accepts an audio clip up to 3 MiB, checks its size and format before
  storing it, and validates the caption, category, and location using the
  same rules as typed wins. The win becomes visible after the recording is
  stored and its reference is saved. A failed audio save keeps the draft
  available for retry. Retrying a saved draft returns the original win.
- Playback is private and starts when the user presses Play on the Timeline.
  A signed-out audio request returns 401. Foreign, unknown, and deleted wins
  return the same 404. The public win response includes an authenticated
  playback URL for voice wins. Storage keys stay server-side.
- Edit can change a voice win's caption, category, and location. The caption
  can be empty because the saved recording is the reflection. Cards and Map
  entries display “Voice win” when the recording has no caption.

## Examples

| State or input | Behavior |
|---|---|
| Record a clip and choose Fitness with Reflection blank | Save creates one Fitness win with an audio player on the Timeline |
| Add a caption to a recording | The card shows the caption and the playable clip |
| Storage fails during save | The draft and recording remain available and the Timeline has no incomplete win |
| Retry after a successful save whose response was lost | The API returns the same win |
| Another signed-in user opens the audio URL | The API returns 404 |
| Microphone access is blocked | The form explains the failure and the typed flow remains available |

## Verify

Run `pnpm test`, `pnpm test:integration`, `pnpm typecheck`, and `pnpm build`.
Cover voice-only creation, preserved typed creation, file limits, storage
failure and retry, signed-out playback, and cross-user isolation. Verify the
player, recording controls, denied access, and microphone cleanup in Chrome
using keyboard navigation, with a real microphone or a controlled audio input.

## Constraints & decisions

- The browser records audio from the microphone. Playback uses the captured
  recording.
- Azure Blob Storage holds the recording bytes using the existing production
  storage setup. An append-only migration adds the fields needed to attach and
  safely retry a recording while preserving existing wins.
- The recorder uses supported browser audio formats. The 3 MiB limit leaves
  room for form metadata in the deployed request.

## Out of scope

Transcription, uploading existing audio files, replacing recordings on saved
wins, public audio sharing, and playback directly on the Map.
