import assert from 'node:assert/strict';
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
import { HANG_GUARD_MS, runBounded } from './helpers/bounded-run.js';
import {
  checkCodeqlResults,
  checkCodeqlUpload,
} from '../scripts/check-codeql-results.mjs';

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
// Exercise the real gate in process. A synchronous Node launch for every
// malformed record blocked one Windows Deno worker for nearly four minutes.
function check(reports, log = 'INFO: interpreted', diagnostics = []) {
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
    return checkCodeqlResults(root, (line) => diagnostics.push(line));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
function rejection(reports, log) {
  const diagnostics = [];
  assert.throws(
    () => check(reports, log, diagnostics),
    /Missing CodeQL SARIF|CodeQL result gate rejected/
  );
  return diagnostics.join('\n');
}

describe('CodeQL local result gate', () => {
  itUnless(sandboxed)(
    'reports clean and failing analyses through the CLI',
    async () => {
      const root = mkdtempSync(join(tmpdir(), 'sarif-cli-'));
      const run = () =>
        runBounded(
          'node',
          [resolve('scripts/check-codeql-results.mjs'), root],
          { timeout: HANG_GUARD_MS }
        );
      try {
        mkdirSync(join(root, 'interpreter'));
        writeFileSync(
          join(root, 'interpreter', 'interpret.log'),
          'INFO: interpreted'
        );
        const file = join(root, 'results.sarif');
        writeFileSync(file, JSON.stringify(report()));
        assert.match((await run()).stdout, /1 clean report/);
        writeFileSync(
          file,
          JSON.stringify(report([{ ruleId: 'test/finding' }]))
        );
        await assert.rejects(
          run(),
          (error) => error.code === 1 && /test\/finding/.test(error.stderr)
        );
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  );
  itUnless(sandboxed)(
    'accepts explicit clean reports from every language',
    () => {
      assert.equal(check([report(), report()]), 2);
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
        rejection(data);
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
        assert.match(rejection([report(), data]), /test\/finding/);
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
          if (['note', 'none'].includes(level)) {
            assert.equal(check([data]), 1);
          } else {
            const diagnostics = rejection([data]);
            for (const text of [
              'extractor/failure',
              'src/example.js:42',
              'Extraction diagnostic',
            ]) {
              assert.ok(diagnostics.includes(text), diagnostics);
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
        assert.equal(check([data]), 1);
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
          assert.match(rejection([data]), /malformed/);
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
    const diagnostics = rejection([data]);
    assert.doesNotMatch(
      diagnostics,
      /::(?:error|add-mask|stop-commands)|##\[error\]/
    );
    assert.match(diagnostics, /spoof/);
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
      assert.match(rejection([report()], log), /interpreter/);
    }
  }
);
