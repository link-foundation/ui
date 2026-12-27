import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itUnless, noPosixShell, sandboxed } from './helpers/skip.js';
const read = (file) => readFileSync(file, 'utf8');
itUnless(sandboxed, noPosixShell)(
  'retries transient npm failures inside the budget and preserves flags and final status',
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'install-'));
    try {
      writeFileSync(
        join(dir, 'npm'),
        `#!/bin/sh
echo "$*" >> "$CALLS"
if [ "$ERROR" = EAI_AGAIN ] && [ "$(wc -l < "$CALLS")" -gt 1 ]; then exit 0; fi
echo "$ERROR" >&2
exit 17
`,
        { mode: 0o755 }
      );
      writeFileSync(
        join(dir, 'sleep'),
        '#!/bin/sh\ncase "$1" in 2|4) exit 0;; *) exec /bin/sleep "$1";; esac\n',
        { mode: 0o755 }
      );
      for (const [error, count, status] of [
        ['EAI_AGAIN', 2, 0],
        ['EUSAGE', 1, 17],
        ['ENETUNREACH', 3, 17],
      ]) {
        const calls = join(dir, error);
        const result = spawnSync(
          'bash',
          [
            'scripts/run-with-budget-warning.sh',
            '30',
            'test',
            'npm',
            'ci',
            '--ignore-scripts',
          ],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              PATH: `${dir}:${process.env.PATH}`,
              ERROR: error,
              CALLS: calls,
              BUDGET_POLL_SECONDS: '0.1',
            },
          }
        );
        assert.equal(result.status, status, result.stdout + result.stderr);
        assert.equal(read(calls), 'ci --ignore-scripts\n'.repeat(count));
        assert.match(result.stdout + result.stderr, new RegExp(error));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
