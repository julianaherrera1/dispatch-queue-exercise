import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../queue.mjs';

// Error 1
test('the same requestId is independent per workspace', () => {
  const queue = createQueue({ dailyLimit: 5, publish: async () => {} });
  const base = { requestId: 'r1', destination: 'channel', scheduledAt: 0 };

  const a = queue.enqueue({ ...base, workspaceId: 'studio-a' });
  const b = queue.enqueue({ ...base, workspaceId: 'studio-b' });
  const replay = queue.enqueue({ ...base, workspaceId: 'studio-a', destination: 'other' });

  assert.notEqual(a.id, b.id);
  assert.deepEqual(replay, a);
  assert.equal(queue.list().length, 2);

  const other = queue.enqueue({ ...base, workspaceId: 'studio-a', requestId: 'r2' });
  assert.notEqual(other.id, a.id);
  assert.equal(queue.list().length, 3);
});

// Error 2
test('a job scheduled exactly at now is due, a future one is not', async () => {
  const published = [];
  const queue = createQueue({ dailyLimit: 5, publish: async job => published.push(job.requestId) });
  const base = { workspaceId: 'studio-a', destination: 'channel' };

  queue.enqueue({ ...base, requestId: 'exact', scheduledAt: 1000 });
  queue.enqueue({ ...base, requestId: 'future', scheduledAt: 1001 });
  await queue.processDue(1000);

  assert.deepEqual(published, ['exact']);
});

// Error 3
test('a cancelled job never reaches the publisher', async () => {
  const published = [];
  const queue = createQueue({ dailyLimit: 5, publish: async job => published.push(job.id) });
  const job = queue.enqueue({ workspaceId: 'a', requestId: 'r', destination: 'c', scheduledAt: 0 });

  queue.cancel(job.id);
  await queue.processDue(1);

  assert.deepEqual(published, []);
  assert.equal(queue.list()[0].status, 'cancelled');
});

// Error 4
test('rejections are retried up to three attempts without blocking others', async () => {
  let badCalls = 0;
  let flakyCalls = 0;
  const queue = createQueue({
    dailyLimit: 10,
    publish: async job => {
      if (job.requestId === 'bad') { badCalls += 1; throw new Error('rejected'); }
      if (job.requestId === 'flaky' && ++flakyCalls === 1) throw new Error('temporary');
    },
  });
  const base = { workspaceId: 'a', destination: 'c', scheduledAt: 0 };
  for (const requestId of ['bad', 'flaky', 'good']) queue.enqueue({ ...base, requestId });

  await queue.processDue(1);
  assert.deepEqual(queue.list().map(j => j.status), ['queued', 'queued', 'sent']);

  await queue.processDue(2);
  await queue.processDue(3);
  await queue.processDue(4);
  const [bad, flaky] = queue.list();

  assert.equal(bad.status, 'failed');
  assert.equal(bad.attempts, 3);
  assert.equal(badCalls, 3);
  assert.equal(flaky.status, 'sent');
  assert.equal(flaky.attempts, 2);
  assert.equal(flaky.lastError, null);
});

// Error 5
test('the daily limit applies per workspace and per UTC day', async () => {
  const published = [];
  const queue = createQueue({
    dailyLimit: 1,
    publish: async job => {
      if (job.requestId === 'bad') throw new Error('rejected');
      published.push(job.requestId);
    },
  });
  const add = (workspaceId, requestId) =>
    queue.enqueue({ workspaceId, requestId, destination: 'c', scheduledAt: 0 });
  add('a', 'bad');
  add('a', 'a1');
  add('a', 'a2');
  add('b', 'b1');

  await queue.processDue(Date.UTC(2027, 0, 5, 23, 58));
  await queue.processDue(Date.UTC(2027, 0, 5, 23, 59));
  assert.deepEqual(published, ['a1', 'b1']);

  await queue.processDue(Date.UTC(2027, 0, 6, 0, 0));
  assert.deepEqual(published, ['a1', 'b1', 'a2']);
});

// Error 6
test('overlapping calls publish once, respect the limit and lock sending jobs', async () => {
  const published = [];
  let release, markStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  const queue = createQueue({
    dailyLimit: 2,
    publish: async job => { published.push(job.requestId); markStarted(); await gate; },
  });
  const add = requestId =>
    queue.enqueue({ workspaceId: 'a', requestId, destination: 'c', scheduledAt: 0 });
  const first = add('r1');
  const second = add('r2');
  add('r3');

  const calls = [queue.processDue(1), queue.processDue(1)];
  await started;
  assert.equal(queue.list()[0].status, 'sending');
  assert.equal(queue.cancel(first.id), false);
  assert.equal(queue.cancel(second.id), true);
  release();
  await Promise.all(calls);

  assert.deepEqual(published, ['r1', 'r3']);
});