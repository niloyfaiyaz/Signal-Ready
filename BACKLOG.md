# Backlog

Minor findings, deferred on purpose. Not release blockers.

## From M1 (saved drives) review
- Storage-eviction wording: `requestPersistentStorage()` result is ignored. If persistence is denied (likely on iOS Safari for non-installed sites), My drives should say the browser may delete drives on its own, not only when site data is cleared.
- "Discard and record again" after a failed save throws the video away without a confirmation.
- A head turn still in progress when recording stops is not closed, so it is missing from the saved events.
- Drive review timeline only shows the last 60 s of the drive (`TurnTimeline` window); a full-drive, scrollable timeline would suit review better.
- Chrome's MediaRecorder WebM files have no duration/cues; seeking ("Jump to this moment") may be unreliable on long recordings. Check on real devices.
- Interruption or recorder error mid-recording discards everything recorded so far (pre-existing behaviour).

## Needs a real phone (cannot be verified with Playwright's fake camera)
- IndexedDB Blob storage and quota for long drives on iOS Safari and Android Chrome.
- Connection reopen after backgrounding on iOS Safari.
