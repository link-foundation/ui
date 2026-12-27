import { it } from 'test-anywhere';
import { parse } from 'yaml';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { itUnless, sandboxed, noPosixShell } from './helpers/skip.js';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const workflow = (name) => read(`.github/workflows/${name}.yml`);
const release = workflow('release');

itUnless(sandboxed, noPosixShell)(
  'keeps an untested revision red and identifies the runner shortage',
  () => {
    const result = spawnSync('bash', ['scripts/check-pipeline-status.sh'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        NEEDS_JSON: JSON.stringify({ test: { result: 'failure' } }),
        JOBS_JSON: JSON.stringify({
          jobs: [
            {
              name: 'Test runtimes (macos-15, deno)',
              conclusion: 'cancelled',
              runner_name: '',
              steps: [],
              annotations: [
                {
                  message:
                    'The job was not acquired by Runner of type hosted even after multiple attempts',
                },
              ],
            },
          ],
        }),
      },
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /Hosted runner not acquired.*macos-15, deno/);
  }
);

itUnless(sandboxed, noPosixShell)(
  'rejects skipped or missing mandatory jobs while allowing conditional skips',
  () => {
    for (const [required, status] of [
      ['test', 1],
      ['missing', 1],
      ['lint', 0],
    ]) {
      const result = spawnSync('bash', ['scripts/check-pipeline-status.sh'], {
        env: {
          ...process.env,
          NEEDS_JSON: JSON.stringify({
            test: { result: 'skipped' },
            lint: { result: 'success' },
          }),
          REQUIRED_SUCCESS_JOBS: required,
        },
      });
      assert.equal(result.status, status);
    }
  }
);

it('checks every root install script at the reviewed version, including macOS', () => {
  const { allowScripts } = JSON.parse(read('package.json'));
  const scripts = Object.entries(JSON.parse(read('package-lock.json')).packages)
    .filter(([, info]) => info.hasInstallScript)
    .map(
      ([path, info]) => `${path.split('node_modules/').at(-1)}@${info.version}`
    );
  assert.deepEqual(
    Object.keys(allowScripts).sort(),
    [...new Set(scripts)].sort()
  );
  assert.ok(
    Object.values(allowScripts).every((value) => typeof value === 'boolean')
  );
});

it('sets up supported Node before either browser container installs dependencies', () => {
  for (const file of ['ui-tests', 'example-app']) {
    const container = workflow(file).split('    container:')[1];
    assert.match(
      container.split('run: npm')[0],
      /uses: actions\/setup-node@.*\s+with:\s+node-version: '24.x'/
    );
  }
});

it('partitions long runtime suites without gaps or duplicate unsharded runs', () => {
  const { exclude, include } = parse(release).jobs.test.strategy.matrix;
  const os = 'windows-2025';
  const partitions = [
    ['bun', 3],
    ['deno', 3],
    ['node', 2],
  ];
  assert.deepEqual(
    exclude,
    partitions.map(([runtime]) => ({ os, runtime }))
  );
  const roots = JSON.parse(read('deno.json')).test.include;
  assert.deepEqual(
    include,
    partitions.flatMap(([runtime, count]) =>
      (runtime === 'deno' ? roots : [undefined]).flatMap((root) =>
        Array.from({ length: count }, (_, i) => ({
          os,
          runtime,
          shard: `${i + 1}/${count}`,
          ...(root && { root }),
        }))
      )
    )
  );
  const command = JSON.parse(read('package.json')).scripts.test;
  assert.ok(
    release.includes(
      command.replace('node --test', 'node --test --test-shard="$NODE_SHARD"')
    )
  );
});

itUnless(sandboxed, noPosixShell)(
  'executes both local shards and retains a failed first result on the same runner',
  () => {
    for (const runtime of ['NODE', 'BUN']) {
      const key = `${runtime}_SHARD`;
      const step = release
        .split(`          ${key}: `)[1]
        .split('      - name:')[0];
      const local = runtime === 'BUN' ? './tests/ ./packages/' : '1/2 2/2';
      assert.equal(step.split('\n')[0], `\${{ matrix.shard || '${local}' }}`);
      const body = step.split('        run: |')[1];
      for (const shards of [local, '2/3']) {
        const result = spawnSync(
          'bash',
          [
            '-e',
            '-c',
            `
          bash() {
            if [[ ${runtime} == BUN ]]; then
              if [[ "$BUN_SHARD" == ./* ]]; then
                [[ "$9" == "$BUN_SHARD" ]] || return 9
              else
                [[ "$9" == --shard ]] || return 9
              fi
              echo "\${@: -1}"
            else
              echo "$${key}"
            fi
            [ "$${key}" != '${local.split(' ')[0]}' ] || return 7
          }
          ${body}
        `,
          ],
          { encoding: 'utf8', env: { ...process.env, [key]: shards } }
        );
        assert.equal(result.status, shards === '2/3' ? 0 : 7, result.stderr);
        assert.equal(
          result.stdout
            .split('\n')
            .filter((line) => /^(?:\d|\.\/)/.test(line))
            .join(' '),
          shards
        );
      }
    }
  }
);

it('makes the lock audit and clink checks prerequisites of both npm writers', () => {
  for (const name of ['release', 'instant-release']) {
    const job = release.split(`\n  ${name}:\n`)[1].split('    steps:')[0];
    assert.ok(job.includes("!contains(needs.*.result, 'abandoned')"));
    const ids = [
      'npm-audit',
      'clink-client',
      'test',
      'lint',
      'release-preflight',
    ];
    if (name === 'release') {
      ids.push(
        'detect-changes',
        'test-compilation',
        'check-file-line-limits',
        'validate-docs'
      );
    }
    for (const id of ids) {
      assert.ok(job.includes(`        ${id},`));
      assert.ok(job.includes(`needs.${id}.result == 'success'`));
    }
  }
});

itUnless(sandboxed, noPosixShell)(
  'resolves the release concurrency policy only for a known ref',
  () => {
    for (const [ref, value] of [
      ['refs/heads/main', 'false'],
      ['refs/pull/354/merge', 'true'],
      ['', 'unknown'],
    ]) {
      const result = spawnSync(
        'bash',
        ['scripts/read-job-cancel-in-progress.sh', 'test'],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            GITHUB_REF: ref,
            WORKFLOW_FILE: '.github/workflows/release.yml',
          },
        }
      );
      assert.equal(result.stdout.trim(), `test\t${value}`);
    }
  }
);

itUnless(sandboxed, noPosixShell)(
  'lets only the terminal verdict fail for an abandoned Kotlin runner',
  () => {
    // Job 158457987637 was cancelled in REST, but abandoned in needs.
    const plan = workflow('kotlin-quality')
      .split("jq -e '")
      .at(-1)
      .split("' <<<")[0];
    assert.match(
      plan,
      /if \.result == "cancelled" or \.result == "abandoned" then true/
    );
    if (spawnSync('jq', ['--version']).status === 0) {
      for (const [result, expected] of [
        ['abandoned', 0],
        ['skipped', 1],
      ]) {
        const input = JSON.stringify({
          plan: { result: 'success', outputs: { kotlin: 'true' } },
          ios: { result },
        });
        assert.equal(spawnSync('jq', ['-e', plan], { input }).status, expected);
      }
    }
    const verdict = spawnSync('bash', ['scripts/check-pipeline-status.sh'], {
      env: {
        ...process.env,
        NEEDS_JSON: JSON.stringify({ ios: { result: 'abandoned' } }),
        JOBS_JSON: '{"jobs":[]}',
      },
      encoding: 'utf8',
    });
    assert.equal(verdict.status, 1);
    assert.match(verdict.stdout, /Failing jobs: ios/);
  }
);

it('builds the same locked clink in CI and both reproduction guides', () => {
  const job = release
    .split('\n  clink-client:\n')[1]
    .split('\n  pipeline-status:')[0];
  const command = job.match(
    /cargo install link-cli --version \d+\.\d+\.\d+ --locked/
  )[0];
  assert.ok(job.includes("CARGO_BUILD_JOBS: '1'"));
  assert.ok(job.includes("CARGO_PROFILE_RELEASE_OPT_LEVEL: '0'"));
  assert.match(
    job,
    /"Install Chromium" npx playwright install --only-shell chromium$/m
  );
  assert.doesNotMatch(job, /--with-deps/);
  for (const guide of [
    'packages/ui-links/README.md',
    'examples/deepcase/README.md',
  ]) {
    assert.ok(read(guide).includes(command), guide);
  }
});

it('splits browser checks without cancelling sibling shards or duplicating snapshots', () => {
  const ui = workflow('ui-tests');
  const job = parse(ui).jobs['ui-tests'];
  const step = (name) => job.steps.find((item) => item.name === name);
  assert.equal(job['timeout-minutes'], 20);
  assert.equal(job.strategy['fail-fast'], false);
  assert.equal(
    job.strategy.matrix.shard,
    "${{ fromJSON(inputs.update-snapshots && '[1]' || '[1,2]') }}"
  );
  assert.ok(job.concurrency.group.includes('${{ matrix.shard }}'));
  const tests = step('Run Playwright tests');
  assert.equal(tests.if, "env.UPDATE_SNAPSHOTS != 'true'");
  assert.equal(tests.env.SHARD, '${{ matrix.shard }}');
  assert.equal(tests.run, 'npm run test:ui -- --shard="$SHARD/2"');
  const update = step('Update screenshot baselines');
  assert.equal(update.if, "env.UPDATE_SNAPSHOTS == 'true'");
  assert.equal(update.run, 'npm run test:ui:update');
  for (const name of [
    'Retain network performance traces',
    'Upload test report and diffs',
  ]) {
    assert.ok(step(name).with.name.includes('${{ matrix.shard }}'));
    assert.equal(step(name).with['if-no-files-found'], 'error');
  }
  assert.equal(
    step('Test native web keyboard actions and accessibility').if,
    'matrix.shard == 1'
  );
  assert.match(
    step('Repeat WebKit overlay theme matrix without retries').if,
    /matrix.shard == 1/
  );
});

it('runs the pinned Playwright CLI without forcing npm consumers offline', () => {
  const ui = workflow('ui-tests');
  for (const source of [ui, release]) {
    assert.doesNotMatch(source, /npx --offline playwright test/);
  }
});
