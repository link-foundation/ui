import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'test-anywhere';
import { itUnless, sandboxed } from './helpers/skip.js';
import { checkCodeqlUpload } from '../scripts/check-codeql-results.mjs';

const report = (results = []) => ({
  version: '2.1.0',
  runs: [
    {
      tool: { driver: { name: 'CodeQL' } },
      invocations: [{ executionSuccessful: true }],
      results,
    },
  ],
});
function check(reports, log = 'INFO: interpreted') {
  const root = mkdtempSync(join(tmpdir(), 'sarif-gate-'));
  try {
    for (const [index, data] of reports.entries()) {
      writeFileSync(
        join(root, `${index}.sarif`),
        typeof data === 'string' ? data : JSON.stringify(data)
      );
    }
    mkdirSync(join(root, 'interpreter'));
    if (log !== null) {
      writeFileSync(join(root, 'interpreter', 'interpret.log'), log);
    }
    return spawnSync(
      'node',
      [resolve('scripts/check-codeql-results.mjs'), root],
      { encoding: 'utf8' }
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
describe('CodeQL local result gate', () => {
  itUnless(sandboxed)(
    'accepts explicit clean reports from every language',
    () => {
      const result = check([report(), report()]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
  );
  for (const data of [
    [],
    ['{'],
    [{}],
    [{ version: '2.1.0', runs: [] }],
    [{ version: '2.1.0', runs: [{}] }],
    [
      {
        version: '2.1.0',
        runs: [
          {
            ...report().runs[0],
            invocations: [{ executionSuccessful: false }],
          },
        ],
      },
    ],
  ]) {
    itUnless(sandboxed)(
      `rejects missing, malformed, or unsuccessful evidence ${JSON.stringify(data)}`,
      () => {
        assert.notEqual(check(data).status, 0);
      }
    );
  }
  for (const level of ['error', 'warning', 'note', 'none', undefined]) {
    itUnless(sandboxed)(
      `rejects a finding with severity ${level} in a later run/file`,
      () => {
        const data = report();
        data.runs.push(
          report([
            {
              ruleId: 'test/finding',
              level,
              message: { text: 'regression finding' },
            },
          ]).runs[0]
        );
        const result = check([report(), data]);
        assert.notEqual(result.status, 0);
        assert.match(result.stdout + result.stderr, /test\/finding/);
      }
    );
  }
  it('makes full analysis and the strict result gate prerequisites of terminal success', () => {
    const workflow = readFileSync('.github/workflows/security.yml', 'utf8');
    assert.match(workflow, /CODEQL_ACTION_DIFF_INFORMED_QUERIES: 'false'/);
    assert.match(workflow, /output: codeql-results/);
    assert.ok(
      workflow.indexOf('scripts/check-codeql-results.mjs') >
        workflow.indexOf('github/codeql-action/analyze@v4')
    );
    assert.match(workflow, /path: codeql-results/);
    assert.match(workflow, /id: analyze\s+env:/);
    assert.ok(
      workflow.includes(
        'CODEQL_SARIF_ID: ${{ steps.analyze.outputs.sarif-id }}'
      )
    );
    assert.match(
      workflow,
      /node scripts\/check-codeql-results.mjs --verify-upload/
    );
  });
});

describe('CodeQL stored analysis', () => {
  const env = {
    CODEQL_SARIF_ID: 'upload-1',
    GITHUB_SHA: 'tested',
    GITHUB_REPOSITORY: 'owner/repo',
  };
  const clean = {
    sarif_id: env.CODEQL_SARIF_ID,
    commit_sha: env.GITHUB_SHA,
    tool: { name: 'CodeQL' },
    error: '',
    warning: '',
    results_count: 0,
  };
  it('checks the exact SARIF after GitHub reports a completed upload', async () => {
    await checkCodeqlUpload(env, async (method, path) => {
      assert.equal(method, 'GET');
      assert.equal(
        path,
        '/repos/owner/repo/code-scanning/analyses?sarif_id=upload-1'
      );
      return [clean];
    });
    await assert.rejects(
      checkCodeqlUpload(env, async () => [
        { ...clean, error: 'Unknown Error' },
      ]),
      /Unknown Error/
    );
  });
  it('rejects absent, ambiguous, stale or incomplete evidence and diagnostics', async () => {
    await assert.rejects(
      checkCodeqlUpload({}, async () => [clean]),
      /Missing/
    );
    for (const data of [
      null,
      [],
      [clean, clean],
      [{}],
      ...[
        { sarif_id: 'other' },
        { commit_sha: 'other' },
        { warning: 'partial' },
        { results_count: 1 },
        { tool: {} },
        { error: null },
      ].map((fields) => [{ ...clean, ...fields }]),
    ]) {
      await assert.rejects(checkCodeqlUpload(env, async () => data));
    }
  });
});

describe('CodeQL extraction diagnostics', () => {
  for (const key of [
    'toolExecutionNotifications',
    'toolConfigurationNotifications',
  ]) {
    for (const level of ['error', 'warning', undefined, 'note', 'none']) {
      itUnless(sandboxed)(
        `${key} enforces ${level ?? 'default warning'} even without findings`,
        () => {
          const data = report();
          data.runs[0].invocations[0][key] = [
            {
              level,
              descriptor: { id: 'extractor/failure' },
              message: { text: 'Extraction diagnostic' },
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: { uri: 'src/example.js' },
                    region: { startLine: 42 },
                  },
                },
              ],
            },
          ];
          const result = check([data]);
          assert.equal(
            result.status,
            ['note', 'none'].includes(level) ? 0 : 1,
            result.stderr
          );
          if (result.status) {
            for (const text of [
              'extractor/failure',
              'src/example.js:42',
              'Extraction diagnostic',
            ]) {
              assert.ok(result.stderr.includes(text), result.stderr);
            }
          }
        }
      );
    }
    itUnless(sandboxed)(
      `${key} accepts CodeQL's empty success diagnostic`,
      () => {
        const data = report();
        data.runs[0].invocations[0][key] = [
          {
            level: 'none',
            descriptor: { id: 'js/diagnostics/successfully-extracted-files' },
            message: { text: '' },
            locations: [
              {
                physicalLocation: { artifactLocation: { uri: 'src/index.js' } },
              },
            ],
          },
        ];
        const result = check([data]);
        assert.equal(result.status, 0, result.stderr);
      }
    );
    for (const value of [
      null,
      {},
      'broken',
      [null],
      [{}],
      [{ level: 'invalid', message: { text: 'bad' } }],
      [{ level: 'none' }],
    ]) {
      itUnless(sandboxed)(
        `${key} rejects malformed evidence ${JSON.stringify(value)}`,
        () => {
          const data = report();
          data.runs[0].invocations[0][key] = value;
          assert.notEqual(check([data]).status, 0);
        }
      );
    }
  }
});

for (const field of ['message', 'ruleId', 'level', 'diagnostic']) {
  itUnless(sandboxed)(`quotes workflow commands from SARIF ${field}`, () => {
    const injected =
      'x\n::error title=spoof::forged\r::add-mask::secret\n::stop-commands::token ##[error]legacy';
    const data = report([
      {
        ruleId: field === 'ruleId' ? injected : 'rule',
        level: field === 'level' ? injected : 'error',
        message: { text: field === 'message' ? injected : 'finding' },
      },
    ]);
    if (field === 'diagnostic') {
      data.runs[0].invocations[0].toolExecutionNotifications = [
        {
          level: 'warning',
          descriptor: { id: injected },
          message: { text: injected },
          locations: [
            { physicalLocation: { artifactLocation: { uri: injected } } },
          ],
        },
      ];
    }
    const result = check([data]);
    assert.equal(result.status, 1);
    assert.doesNotMatch(
      result.stderr,
      /::(?:error|add-mask|stop-commands)|##\[error\]/
    );
    assert.match(result.stderr, /spoof/);
  });
}

itUnless(sandboxed)(
  'requires clean interpreter evidence alongside successful SARIF',
  () => {
    for (const log of [
      null,
      '',
      'ERROR: While processing path-problem rule actions/cache-poisoning/poisonable-step, got end node that does not appear in graph: Run Step.',
    ]) {
      assert.equal(check([report()], log).status, 1);
    }
  }
);
