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

// On PR 354 both Swift matrices were abandoned. The two reusable verdicts
// and the parent gate all failed solely because their dependencies did.
const swift = read('837e1a3c/swift');
const annotations = read('837e1a3c/annotations');
assert.equal(swift.jobs.length, swift.total_count);
for (const job of swift.jobs) {
  if (['cancelled', 'failure'].includes(job.conclusion)) {
    job.annotations = annotations[job.id];
  }
}
const nested = classifyJobs(swift.jobs);
console.log(nested);
assert.deepEqual(nested, {
  unacquired: ['parser / tests (macos-15)', 'root / tests (macos-15)'],
  failed: [],
});
