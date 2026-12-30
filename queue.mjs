const MAX_ATTEMPTS = 3;

export function createQueue({ dailyLimit, publish }) {
  const jobs = [];
  let nextId = 1;
  let tail = Promise.resolve();

  function enqueue({ workspaceId, requestId, destination, scheduledAt }) {
    const existing = jobs.find(
      job => job.workspaceId === workspaceId && job.requestId === requestId
    );
    if (existing) return { ...existing };

    const job = {
      id: String(nextId++),
      workspaceId,
      requestId,
      destination,
      scheduledAt,
      status: 'queued',
      attempts: 0,
      sentAt: null,
      lastError: null,
    };
    jobs.push(job);
    return { ...job };
  }

  function cancel(id) {
    const job = jobs.find(row => row.id === id);
    if (job?.status !== 'queued') return false;
    job.status = 'cancelled';
    return true;
  }

  function list() {
    return jobs.map(job => ({ ...job }));
  }

  // Run passes one at a time so overlapping calls cannot collide
  function processDue(now) {
    const run = tail.then(() => processPass(now));
    tail = run.catch(() => {});
    return run;
  }

  async function processPass(now) {
    const due = jobs
      .filter(job => job.status === 'queued' && job.scheduledAt <= now)
      .sort((a, b) => a.scheduledAt - b.scheduledAt || Number(a.id) - Number(b.id));

    const utcDay = time => new Date(time).toISOString().slice(0, 10);

    for (const job of due) {
      // It may have been cancelled while an earlier job was sending
      if (job.status !== 'queued') continue;

      const sentToday = jobs.filter(
        row => row.workspaceId === job.workspaceId &&
          row.status === 'sent' &&
          utcDay(row.sentAt) === utcDay(now)
      ).length;
      if (sentToday >= dailyLimit) continue;

      job.status = 'sending';
      job.attempts += 1;
      try {
        await publish({ ...job });
        job.status = 'sent';
        job.sentAt = now;
        job.lastError = null;
      } catch (error) {
        job.lastError = error instanceof Error ? error.message : String(error);
        job.status = job.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued';
      }
    }
  }

  return { enqueue, cancel, list, processDue };
}