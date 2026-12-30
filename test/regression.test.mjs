import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../queue.mjs';

test('the same requestId is independent per workspace', () => {
  const queue = createQueue({ dailyLimit: 5, publish: async () => {} });
  const base = { requestId: 'r1', destination: 'channel', scheduledAt: 0 };

  const a = queue.enqueue({ ...base, workspaceId: 'studio-a' });
  const b = queue.enqueue({ ...base, workspaceId: 'studio-b' });
  const replay = queue.enqueue({ ...base, workspaceId: 'studio-a', destination: 'other' });

  assert.notEqual(a.id, b.id);
  assert.deepEqual(replay, a);
  assert.equal(queue.list().length, 2);
});

test('a job scheduled exactly at now is due, a future one is not', async () => {
  const published = [];
  const queue = createQueue({ dailyLimit: 5, publish: async job => published.push(job.requestId) });
  const base = { workspaceId: 'studio-a', destination: 'channel' };

  queue.enqueue({ ...base, requestId: 'exact', scheduledAt: 1000 });
  queue.enqueue({ ...base, requestId: 'future', scheduledAt: 1001 });
  await queue.processDue(1000);

  assert.deepEqual(published, ['exact']);
});