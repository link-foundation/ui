import { describe, expect } from 'test-anywhere';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  assertReleaseMetadataOnly,
  stageReleaseMetadata,
  assertSameReleaseTree,
} from '../scripts/release-metadata.mjs';
import { runCommand } from '../scripts/run-command.mjs';
import { itUnless, sandboxed } from './helpers/skip.js';

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr);
  }
  return result.stdout.trim();
}

describe('release metadata attestation', () => {
  itUnless(sandboxed)(
    'checks a real version commit against its validated parent',
    async () => {
      const cwd = mkdtempSync(join(tmpdir(), 'release-metadata-'));
      try {
        git(cwd, 'init', '-q');
        git(cwd, 'config', 'user.email', 'test@example.com');
        git(cwd, 'config', 'user.name', 'Test');
        git(cwd, 'config', 'core.autocrlf', 'false');
        mkdirSync(join(cwd, '.changeset'));
        writeFileSync(join(cwd, '.changeset', 'fix.md'), '# fix\n');
        writeFileSync(join(cwd, 'package.json'), '{}\n');
        writeFileSync(join(cwd, 'src.js'), 'export const value = 1;\n');
        mkdirSync(join(cwd, 'packages', 'ui-test'), { recursive: true });
        const workspace = join(cwd, 'packages', 'ui-test');
        writeFileSync(join(workspace, 'package.json'), '{}\n');
        git(cwd, 'add', '-A');
        git(cwd, 'commit', '-qm', 'validated');
        const parentSha = git(cwd, 'rev-parse', 'HEAD');

        git(cwd, 'rm', '-q', '.changeset/fix.md');
        writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.1"}\n');
        writeFileSync(join(workspace, 'package.json'), '{"version":"1.0.1"}\n');
        writeFileSync(join(workspace, 'CHANGELOG.md'), '# Release\n');
        writeFileSync(join(cwd, 'unrelated.txt'), 'untracked');

        const runner = (command, args, options) =>
          runCommand(command, args, { ...options, cwd });

        const options = { runner, logger: { log() {} } };
        await stageReleaseMetadata(options);
        git(cwd, 'commit', '-qm', '1.0.1');
        const headSha = git(cwd, 'rev-parse', 'HEAD');
        expect(git(cwd, 'status', '--porcelain')).toBe('?? unrelated.txt');
        await assertSameReleaseTree(headSha, options);
        let stale;
        try {
          await assertSameReleaseTree(parentSha, options);
        } catch (error) {
          stale = error;
        }
        expect(stale?.message).toContain('differs from the validated release');
        expect(
          await assertReleaseMetadataOnly({
            runner,
            parentSha,
            logger: { log() {} },
          })
        ).toBe(headSha);

        let rejected;
        try {
          await assertReleaseMetadataOnly({
            runner,
            parentSha: headSha,
            logger: { log() {} },
          });
        } catch (error) {
          rejected = error;
        }
        expect(rejected?.message).toContain('differs from validated parent');

        writeFileSync(join(cwd, 'src.js'), 'export const value = 2;\n');
        git(cwd, 'add', 'src.js');
        git(cwd, 'commit', '-qm', 'unexpected source change');
        rejected = undefined;
        try {
          await assertReleaseMetadataOnly({
            runner,
            parentSha: headSha,
            logger: { log() {} },
          });
        } catch (error) {
          rejected = error;
        }
        expect(rejected?.message).toContain('M src.js');
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    }
  );
});
