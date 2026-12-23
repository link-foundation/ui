// Reconstruct the recorded run attempt offline. Never send a rerun request.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyJobs } from '../../scripts/rerun-unacquired.mjs';

const read = (file) =>
  JSON.parse(readFileSync(`dev/log/issues/353/pulls/354/${file}.json`, 'utf8'));
const { jobs, total_count: total } = read('attempt');
assert.equal(jobs.length, total);
for (const [id, file] of [
  [158182548696, 'annotations'],
  [158197341772, 'gate-annotations'],
]) {
  jobs.find((job) => job.id === id).annotations = read(file);
}
const result = classifyJobs(jobs);
console.log(result);
assert.deepEqual(result, {
  unacquired: ['Test runtimes (macos-15, deno)'],
  failed: [],
});
