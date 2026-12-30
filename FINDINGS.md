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

## 3. Cancelled jobs were published
- **Reproduce:** enqueue, cancel, then call `processDue`.
- **Expected:** no publish; status stays `cancelled`.
- **Observed:** the job was published and marked `sent`.
- **Change:** only process jobs with status `queued`.
- **Why the test catches it:** it asserts the publisher is never called.

## 4. Rejections stopped the pass and retries were wrong
- **Reproduce:** enqueue three due jobs where one is always rejected, one is rejected once and one succeeds, then call `processDue` several times.
- **Expected:** other jobs still run; a job becomes `failed` after its third failed attempt; a later success clears `lastError`.
- **Observed:** `processDue` threw on the first rejection, a job needed a fourth failure to become `failed`, and `lastError` was never cleared.
- **Change:** record the error without rethrowing, use `attempts >= MAX_ATTEMPTS`, and set `lastError = null` on success.
- **Why the test catches it:** it checks statuses, attempt counts, publisher calls and `lastError` across several passes.

## 5. The daily limit was global and never reset
- **Reproduce:** with `dailyLimit: 1`, queue jobs for two workspaces and process across UTC midnight.
- **Expected:** each workspace gets one successful publish per UTC day.
- **Observed:** one successful publish blocked every workspace permanently.
- **Change:** count sent jobs by workspace and UTC day, and `continue` instead of `return`.
- **Why the test catches it:** it covers two workspaces, a rejected attempt and the midnight boundary.