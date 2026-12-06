# Backlog

Minor findings, deferred on purpose. Not release blockers.

## From M1 (saved drives) review
- Storage-eviction wording: `requestPersistentStorage()` result is ignored. If persistence is denied (likely on iOS Safari for non-installed sites), My drives should say the browser may delete drives on its own, not only when site data is cleared.
- "Discard and record again" after a failed save throws the video away without a confirmation.
- A head turn still in progress when recording stops is not closed, so it is missing from the saved events.
- Drive review timeline only shows the last 60 s of the drive (`TurnTimeline` window); a full-drive, scrollable timeline would suit review better.
- Chrome's MediaRecorder WebM files have no duration/cues; seeking ("Jump to this moment") may be unreliable on long recordings. Check on real devices.
- Interruption or recorder error mid-recording discards everything recorded so far (pre-existing behaviour).

## From M2 (maneuver checks) review
- A "found" turn can start before the search window (a long turn overlapping it), so "starting 8.0 s before" can exceed the 5 s window the text implies. Consider saying "overlapping" in that case.
- Tag times use the video position; head-turn event times count from when the recorder started. They should be within a few hundred ms (WebM timestamp offsets); verify on real devices.
- Keep the "N of M" summary as neutral counts; do not turn it into a percentage or score.
- Tag edits are last-write-wins on the whole list: two tabs open on the same drive could drop each other's tags. Store add/remove operations instead if that matters.
- DriveReview does not clear a tag-save error when switching drives without remounting (not reachable in the current navigation).
- A timeline marker for each tag would make tags easier to spot.

## Needs a real phone (cannot be verified with Playwright's fake camera)
- IndexedDB Blob storage and quota for long drives on iOS Safari and Android Chrome.
- Connection reopen after backgrounding on iOS Safari.
