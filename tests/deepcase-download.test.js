import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { it } from 'test-anywhere';
import { download } from '../examples/deepcase/upstream.mjs';

const fixture = '[{"id":1}]';
const digest = createHash('sha512').update(fixture).digest('base64');

function simulate(...statuses) {
  const requests = [];
  const delays = [];
  return {
    requests,
    delays,
    read: () =>
      download('fixture', digest, {
        mirror: 'pinned-mirror',
        sleepFn: (ms) => delays.push(ms),
        fetchImpl: async (url, options) => {
          requests.push(url);
          const status = statuses.shift();
          if (status instanceof Error) {
            throw status;
          }
          if (status === 200) {
            assert.ok(options.signal);
          }
          return new globalThis.Response(status === 201 ? '{}' : fixture, {
            status,
          });
        },
      }),
  };
}

it('recovers a Deepcase core fixture after HTTP 503 with a bounded read', async () => {
  const probe = simulate(503, 200);
  assert.equal((await probe.read()).toString(), fixture);
  assert.deepEqual(probe.requests, ['fixture', 'fixture']);
  assert.deepEqual(probe.delays, [500]);
});

it('uses the pinned mirror on the last transient failure and stops after three reads', async () => {
  const probe = simulate(new TypeError('fetch failed'), 429, 503);
  await assert.rejects(probe.read(), /503/);
  assert.deepEqual(probe.requests, ['fixture', 'fixture', 'pinned-mirror']);
  assert.deepEqual(probe.delays, [500, 1000]);
});

it('refuses permanent download failures and wrong content without retry', async () => {
  for (const status of [403, 404, 201]) {
    const probe = simulate(status);
    await assert.rejects(probe.read(), /403|404|Integrity/);
    assert.deepEqual(probe.requests, ['fixture']);
  }
});
