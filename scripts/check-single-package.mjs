#!/usr/bin/env node
/** Keep the npm release boundary at the repository root (issue #356). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// These existing tools have separate install trees and must stay private.
// In particular, no directory under packages/ may create a new package scope.
const privateTools = new Set([
  '.github/actions/artifact-transport/package.json',
  'examples/deepcase/package.json',
  'examples/react-native/package.json',
  'examples/react/package.json',
  'examples/universal-app/compat/temp-rimraf/package.json',
  'examples/universal-app/package.json',
  'examples/vue/package.json',
]);

export function checkManifest(path, manifest) {
  const fail = (reason) => {
    throw new Error(
      `${path}: ${reason}. Add a subpath to @link-foundation/ui instead.`
    );
  };
  if (path === 'package.json') {
    if (manifest.name !== '@link-foundation/ui' || manifest.private) {
      fail('the root must publish @link-foundation/ui');
    }
  } else if (!privateTools.has(path) || manifest.private !== true) {
    fail('unexpected npm package');
  }
  if (Object.hasOwn(manifest, 'workspaces')) {
    fail('npm workspaces are disabled');
  }
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (name.startsWith('@link-foundation/ui-')) {
        fail(`obsolete dependency ${name}`);
      }
    }
  }
}

export function checkSinglePackage(cwd = '.') {
  // Check new local files as well as tracked files, including tracked files
  // under ignored paths. Git supplies slash-separated paths on Windows too.
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '-z',
      '--',
      ':(icase)package.json',
      ':(icase)**/package.json',
    ],
    { cwd, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean);
  if (!files.includes('package.json')) {
    throw new Error('Missing root package.json');
  }
  for (const path of files) {
    checkManifest(path, JSON.parse(readFileSync(resolve(cwd, path), 'utf8')));
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  checkSinglePackage();
}
