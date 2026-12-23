// Run after installing the isolated SDK, before using runner credentials.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { artifactSearch } from './search.mjs';
import { collectArtifactFiles } from '../../../scripts/artifact-files.mjs';

const root = await mkdtemp(join(tmpdir(), 'artifact-search-'));
try {
  const dir = join(root, 'build');
  await mkdir(dir);
  const apk = join(dir, 'test.apk');
  const alias = join(dir, 'alias.apk');
  await writeFile(apk, 'test');
  await writeFile(join(dir, '.token'), 'private');
  await symlink(apk, alias);
  await symlink('missing', join(dir, 'dangling.apk'));
  for (const pattern of [dir, join(dir, '**', '*.apk')]) {
    const input = [pattern, join(root, 'optional', '*.zip')].join('\n');
    const result = await collectArtifactFiles(artifactSearch(input), input);
    assert.deepEqual(result, { root, files: [alias, apk] });
  }
  await assert.rejects(
    collectArtifactFiles(artifactSearch(`${dir}\n!${dir}`), dir),
    /missing or empty/
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
