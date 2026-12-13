# Deploy and check voice wins

## Before deploying

From the release branch, set `DATABASE_URL` to the target database's connection
string in a trusted shell and run `pnpm db:migrate`. Verify
`applied migration 0006_win_audio.sql` or `migration 0006_win_audio.sql already applied`.
Apply it to Production before merging a release that deploys automatically.

The change adds a nullable column to `Win`. Existing deployed releases continue
working after the migration. Use the usual production storage configuration
`AZURE_STORAGE_CONNECTION_STRING` and keep the attachments container private.

## Check the deployment

1. Sign in and record a short voice win with a category and an empty reflection.
2. Save the win, reload the Timeline, and play the recording.
3. Sign out. Opening the audio route returns 401. Signing in as a different user
   and opening the same route returns 404.
4. If recording is unavailable, verify the site uses HTTPS and check browser
   microphone permission. If saving or playback fails, check the storage
   connection and the corresponding wins route in the runtime logs.
