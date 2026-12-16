import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, it, expect } from 'test-anywhere';
import {
  HANG_GUARD_MS,
  removeFixture,
  runBounded,
} from './helpers/bounded-run.js';
import { itUnless, sandboxed } from './helpers/skip.js';

/**
 * The first npm run on a Windows runner reads npm from a cold, busy system
 * disk. On top of that, npm 10 turns on Node's compile cache and writes
 * about 550 cache files while npx exits, plus a debug log file. These writes
 * delayed the nested `npx prettier` by seconds and are not part of the
 * release check, so the fixture turns them off.
 */
const COLD_START_WRITES_OFF = {
  NODE_DISABLE_COMPILE_CACHE: '1',
  npm_config_logs_max: '0',
};

const config = JSON.parse(readFileSync('.changeset/config.json', 'utf8'));

function inheritedTraceOptions(env) {
  return env.CHANGESET_FIXTURE_ROOT_ONLY
    ? env.NODE_OPTIONS || ''
    : `${env.NODE_OPTIONS || ''} --require="${resolve('experiments/trace-changeset-fixture.cjs').replaceAll('\\', '/')}"`;
}

function createTraceFile(cwd, index) {
  const traceFile = join(cwd, `command-${index}.trace`);
  writeFileSync(traceFile, '');
  return { traceFile, trace: () => readFileSync(traceFile, 'utf8') };
}

function createPrettierBins(dependencies) {
  const bin = join(dependencies, '.bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'prettier'),
    '#!/bin/sh\nexec node "$(dirname "$0")/../prettier/bin/prettier.cjs" "$@"\n',
    { mode: 0o755 }
  );
  // npx can run the Windows shim outside .bin, so anchor it to the fixture.
  const cli = join(dependencies, 'prettier/bin/prettier.cjs');
  writeFileSync(join(bin, 'prettier.cmd'), `@echo off\r\nnode "${cli}" %*\r\n`);
}

function cleanupLinkedFixture(cwd, links, failure) {
  removeFixture(cwd, failure, (path, options) => {
    for (const link of links) {
      if (existsSync(link)) {
        unlinkSync(link);
      }
    }
    rmSync(path, options);
  });
}

/**
 * Copy the ui-core manifest and a ui-core changeset into the fixture. The npm
 * workspaces root is private; releases version the publishable workspace
 * package only.
 */
function writeWorkspaceFixture(cwd) {
  const packageDir = join(cwd, 'packages/ui-core');
  mkdirSync(packageDir, { recursive: true });
  const packageManifest = readFileSync(
    'packages/ui-core/package.json',
    'utf8'
  ).replaceAll('\r\n', '\n');
  writeFileSync(join(packageDir, 'package.json'), packageManifest);
  const pkg = JSON.parse(packageManifest);
  writeFileSync(
    join(cwd, '.changeset/release-check.md'),
    `---\n"${pkg.name}": patch\n---\n\nCheck release versioning.\n`
  );
  return { packageDir, pkg };
}

function prepareReleaseFixture() {
  // npx resolves the working directory, including macOS's /var alias.
  const cwd = mkdtempSync(join(realpathSync(tmpdir()), 'changeset-version-'));
  const dependencies = join(cwd, 'node_modules');
  const links = [
    join(dependencies, '@changesets/cli'),
    join(dependencies, 'prettier'),
  ];
  for (const file of [
    'package.json',
    // Changesets detects npm workspaces through the npm lock file.
    'package-lock.json',
    'deno.json',
    'deno.lock',
    '.prettierrc',
  ]) {
    copyFileSync(file, join(cwd, file));
  }
  mkdirSync(join(cwd, '.changeset'));
  copyFileSync('.changeset/config.json', join(cwd, '.changeset/config.json'));
  // Match the Linux release runner even when the checkout uses Windows CRLF.
  const manifest = readFileSync(join(cwd, 'package.json'), 'utf8').replaceAll(
    '\r\n',
    '\n'
  );
  writeFileSync(join(cwd, 'package.json'), manifest);
  const rootVersion = JSON.parse(manifest).version;
  const { packageDir, pkg } = writeWorkspaceFixture(cwd);
  // Deno's automatic installation does not promise npm-style bin links.
  // Give npm a minimal local tree with the actual installed CLI/formatter.
  mkdirSync(join(dependencies, '@changesets'), { recursive: true });
  for (const link of links) {
    const relative = link.slice(dependencies.length + 1);
    symlinkSync(resolve('node_modules', relative), link, 'junction');
  }
  createPrettierBins(dependencies);
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === 'PATH');
  assert.ok(pathKey, 'The release fixture needs Node and npm on PATH');
  env[pathKey] = env[pathKey]
    .split(delimiter)
    .filter(
      (dir) =>
        !['deno', 'deno.exe', 'deno.cmd'].some((name) =>
          existsSync(join(dir, name))
        )
    )
    .join(delimiter);
  assert.equal(spawnSync('deno', ['--version'], { env }).error?.code, 'ENOENT');
  // Keep every temporary file of the nested npx run inside the fixture.
  const fixtureTmp = join(cwd, 'tmp');
  mkdirSync(fixtureTmp);
  return {
    cwd,
    links,
    env,
    manifest,
    rootVersion,
    packageDir,
    pkg,
    fixtureTmp,
  };
}

describe('Changesets release formatter', () => {
  it('uses the same formatter as the project formatting check', () => {
    expect(config.format).toBe('prettier');
  });

  it('references the release Changesets config schema', () => {
    // Deno installs dependencies lazily; this read-only job never runs Changesets.
    const isDeno = typeof Deno !== 'undefined';
    const metadata = JSON.parse(
      readFileSync(
        isDeno
          ? 'package-lock.json'
          : 'node_modules/@changesets/config/package.json',
        'utf8'
      )
    );
    const version = isDeno
      ? metadata.packages['node_modules/@changesets/config'].version
      : metadata.version;
    expect(config.$schema).toBe(
      `https://unpkg.com/@changesets/config@${version}/schema.json`
    );
  });

  itUnless(sandboxed)(
    'versions and formats the real package with Deno absent from PATH',
    async () => {
      const {
        cwd,
        links,
        env,
        manifest,
        rootVersion,
        packageDir,
        pkg,
        fixtureTmp,
      } = prepareReleaseFixture();
      let failure;
      try {
        const budgetMs = HANG_GUARD_MS;
        let commandIndex = 0;
        const run = async (file, args) => {
          const events = [];
          const { traceFile, trace } = createTraceFile(cwd, commandIndex++);
          try {
            const { stderr, elapsedMs } = await runBounded(
              'node',
              [
                '--require',
                resolve('experiments/trace-changeset-fixture.cjs'),
                resolve(file),
                ...args,
              ],
              {
                cwd,
                env: {
                  ...env,
                  DEBUG_CHANGESET_FIXTURE: '1',
                  CHANGESET_FIXTURE_STARTED_AT: String(Date.now()),
                  CHANGESET_FIXTURE_TRACE_FILE: traceFile,
                  NODE_OPTIONS: inheritedTraceOptions(env),
                  // Release formatting must use installed dependencies, never fetch.
                  npm_config_offline: 'true',
                  npm_config_yes: 'false',
                  npm_config_loglevel: 'verbose',
                  TMPDIR: fixtureTmp,
                  TEMP: fixtureTmp,
                  TMP: fixtureTmp,
                  ...COLD_START_WRITES_OFF,
                },
                timeout: budgetMs,
                trace: (event) => events.push(event),
              }
            );
            // Show where the time went while an overrun can still be acted on.
            if (elapsedMs > budgetMs / 2 || env.DEBUG_CHANGESET_FIXTURE) {
              console.error(
                `${file} took ${elapsedMs} of ${budgetMs} ms\nParent events: ${JSON.stringify(events)}\n${trace()}\n${stderr}`
              );
            }
            return trace();
          } catch (error) {
            assert.fail(
              `${error}\nParent events: ${JSON.stringify(events)}\n${trace()}\n${error.stdout}\n${error.stderr}`
            );
          }
        };
        const versionTrace = await run('node_modules/@changesets/cli/bin.js', [
          'version',
        ]);
        // Check the nested npx invocation before the separate Prettier check.
        // Root-only profiling deliberately disables child preloads.
        if (!env.CHANGESET_FIXTURE_ROOT_ONLY) {
          const cli = join(cwd, 'node_modules/prettier/bin/prettier.cjs');
          expect(versionTrace).toContain(
            `preload: {"entry":${JSON.stringify(cli)}`
          );
        }
        const versionParts = pkg.version.split('.').map(Number);
        versionParts[2] += 1;
        expect(
          JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
            .version
        ).toBe(versionParts.join('.'));
        expect(
          JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).version
        ).toBe(rootVersion);
        expect(readFileSync(join(cwd, 'package.json'), 'utf8')).toBe(manifest);
        expect(existsSync(join(cwd, '.changeset/release-check.md'))).toBe(
          false
        );
        expect(existsSync(join(cwd, 'CHANGELOG.md'))).toBe(false);
        expect(
          readFileSync(join(packageDir, 'CHANGELOG.md'), 'utf8')
        ).toContain('Check release versioning.');
        // npm enables Node's compile cache in os.tmpdir(); a cold run writes
        // hundreds of files there while the formatter's npx process exits.
        expect(readdirSync(fixtureTmp)).toEqual([]);
        await run('node_modules/prettier/bin/prettier.cjs', [
          '--check',
          'packages/ui-core/package.json',
          'packages/ui-core/CHANGELOG.md',
        ]);
      } catch (error) {
        failure = error;
        throw error;
      } finally {
        // Remove shared dependency links without traversing their targets.
        cleanupLinkedFixture(cwd, links, failure);
      }
    }
  );
});

describe('credential-free PR release versioning', () => {
  it('only runs offline versioning when the fresh merge has pending changesets', () => {
    const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
    const lint = workflow.split('\n  lint:')[1].split('\n  test:')[0];
    const detect = lint.indexOf('Check for pending changesets (PR only)');
    const version = lint.indexOf('Dry-run release versioning (PR only)');
    const eslint = lint.indexOf('Run ESLint');
    expect(lint).toContain('needs: [detect-changes]');
    expect(detect).toBeGreaterThan(lint.indexOf('Simulate fresh merge'));
    expect(version).toBeGreaterThan(detect);
    expect(eslint).toBeGreaterThan(version);
    expect(lint.indexOf('Check formatting')).toBeGreaterThan(eslint);
    const detection = lint.slice(detect, version);
    expect(detection).toContain('id: pending_changesets');
    expect(detection).toContain("if: github.event_name == 'pull_request'");
    expect(detection).toContain('run: node scripts/check-changesets.mjs');
    const dryRun = lint.slice(version, eslint);
    expect(dryRun).toContain(
      "if: github.event_name == 'pull_request' && steps.pending_changesets.outputs.has_changesets == 'true'"
    );
    expect(dryRun).toContain("npm_config_offline: 'true'");
    expect(dryRun).toContain("npm_config_ignore_scripts: 'true'");
    expect(dryRun).toContain('npm run changeset:version');
    expect(dryRun).toContain(
      "trap 'git restore --source=HEAD --staged --worktree -- .' EXIT"
    );
  });
});
