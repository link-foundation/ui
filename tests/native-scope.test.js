import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'test-anywhere';
import { parse } from 'yaml';
import { testedLogBase } from '../scripts/native-scope.mjs';
import { itUnless, sandboxed } from './helpers/skip.js';

itUnless(sandboxed)(
  'requires successful coverage of the exact PR before reusing native checks',
  async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'ui-native-scope-'));
    const git = (...args) =>
      execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    const commit = (path, content = path) => {
      writeFileSync(join(cwd, path), content);
      git('add', path);
      git(
        '-c',
        'user.name=CI',
        '-c',
        'user.email=ci@example.invalid',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=.git/no-hooks',
        'commit',
        '-qm',
        path
      );
      return git('rev-parse', 'HEAD');
    };
    try {
      git('init', '-q', '-b', 'main');
      const base = commit('base');
      const before = commit('Package.swift');
      mkdirSync(join(cwd, 'dev/log'), { recursive: true });
      const after = commit('dev/log/session.log');
      const event = {
        action: 'synchronize',
        before,
        after,
        pull_request: { number: 1, head: { sha: after }, base: { sha: base } },
      };
      const run = {
        head_sha: before,
        status: 'completed',
        conclusion: 'success',
        event: 'pull_request',
        path: '.github/workflows/swift.yml',
        pull_requests: [{ number: 1 }],
      };
      const options = {
        cwd,
        event,
        repository: 'test/ui',
        workflowRef: 'test/ui/.github/workflows/swift.yml@refs/pull/1/merge',
        request: async () => ({ workflow_runs: [run] }),
      };
      assert.equal(await testedLogBase(options), before);
      for (const override of [
        { conclusion: 'failure' },
        { head_sha: after },
        { status: 'queued' },
        { path: 'other.yml' },
        { event: 'push' },
        { pull_requests: [{ number: 2 }] },
      ]) {
        assert.equal(
          await testedLogBase({
            ...options,
            request: async () => ({ workflow_runs: [{ ...run, ...override }] }),
          }),
          ''
        );
      }
      assert.equal(
        await testedLogBase({
          ...options,
          request: async () => {
            throw new Error('offline');
          },
        }),
        ''
      );
      for (const override of [
        { action: 'opened' },
        { before: base },
        { pull_request: { ...event.pull_request, base: { sha: after } } },
      ]) {
        assert.equal(
          await testedLogBase({ ...options, event: { ...event, ...override } }),
          ''
        );
      }
      const resumed = commit('dev/log/session.log', 'resumed');
      const resumedEvent = {
        ...event,
        before: after,
        after: resumed,
        pull_request: { ...event.pull_request, head: { sha: resumed } },
      };
      assert.equal(
        await testedLogBase({
          ...options,
          event: resumedEvent,
          request: async () => ({
            workflow_runs: [{ ...run, head_sha: after }],
          }),
        }),
        after
      );
      const next = commit('code');
      assert.equal(await testedLogBase(options), '');
      event.after = next;
      event.pull_request.head.sha = next;
      assert.equal(await testedLogBase(options), '');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);

it('limits native reuse to build scopes while scanning every introduced commit', () => {
  const jobs = (name) =>
    parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8')).jobs;
  for (const [file, targets] of Object.entries({
    swift: ['root', 'parser'],
    kotlin: ['quality'],
    'example-app': ['desktop-package'],
    'publish-swift': ['verify'],
  })) {
    const workflow = jobs(file);
    assert.equal(
      workflow['native-scope'].uses,
      './.github/workflows/native-scope.yml'
    );
    for (const target of targets) {
      const job = workflow[target];
      assert.equal(job.needs, 'native-scope');
      assert.match(
        job.if ?? job.with['tested-base'],
        /needs\.native-scope\.outputs\.tested-base/
      );
    }
  }
  const { detect, quality } = jobs('swift-ci');
  assert.match(detect.steps.at(-1).env.CI_BASE, /inputs\.tested-base/);
  assert.equal(quality.env.CI_BASE, '${{ needs.detect.outputs.base }}');
  assert.equal(quality.if, "github.event_name != 'schedule'");
  assert.match(
    jobs('kotlin-quality').plan.outputs.kotlin,
    /inputs\.tested-base/
  );
});
