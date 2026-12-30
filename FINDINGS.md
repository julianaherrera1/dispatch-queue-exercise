# Findings

## 1. Request deduplication ignored the workspace
- **Reproduce:** enqueue `r1` for `studio-a`, then `r1` for `studio-b`.
- **Expected:** two separate jobs.
- **Observed:** the second call returned the `studio-a` job.
- **Change:** match on both `workspaceId` and `requestId`.
- **Why the test catches it:** it asserts the two ids differ, and that a replay keeps the original destination.

## 2. Jobs due exactly at `now` were skipped
- **Reproduce:** schedule a job at `1000` and call `processDue(1000)`.
- **Expected:** the job is published; a job at `1001` is not.
- **Observed:** nothing was published.
- **Change:** compare with `<=` instead of `<`.
- **Why the test catches it:** it checks the exact boundary and the next millisecond.