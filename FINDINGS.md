# Findings

## 1. Request deduplication ignored the workspace
- **Reproduce:** enqueue `r1` for `studio-a`, then `r1` for `studio-b`.
- **Expected:** two separate jobs.
- **Observed:** the second call returned the `studio-a` job.
- **Change:** match on both `workspaceId` and `requestId`.
- **Why the test catches it:** it asserts the two ids differ, and that a replay keeps the original destination.

