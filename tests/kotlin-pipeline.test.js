import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect } from 'test-anywhere';
import { planKotlinChecks } from '../kotlin/scripts/ci.mjs';
import { itUnless, noPosixShell, sandboxed } from './helpers/skip.js';

const workflow = readFileSync('.github/workflows/kotlin.yml', 'utf8');
const additionalPaths =
  /^ {6}additional-paths: \|\r?\n((?:^ {8}\S.*\r?\n)+)/m.exec(workflow)?.[1];

describe('Kotlin pilot routing', () => {
  itUnless(sandboxed)(
    'routes Kotlin sources and shared fixtures while skipping JS-only edits',
    () => {
      expect(typeof additionalPaths).toBe('string');
      const cwd = mkdtempSync(join(tmpdir(), 'ui-kotlin-pipeline-'));

      function git(...args) {
        return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
      }

      function commit(path) {
        const file = join(cwd, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, '');
        git('add', '--', path);
        git('commit', '-qm', path);
      }

      try {
        git('init', '-q', '-b', 'main');
        git('config', 'user.name', 'CI fixture');
        git('config', 'user.email', 'fixture@example.invalid');
        git('config', 'commit.gpgsign', 'false');
        git('config', 'core.hooksPath', '.git/no-hooks');
        git('commit', '--allow-empty', '-qm', 'base');

        for (const [path, expected] of [
          ['packages/ui-kotlin/src/commonMain/kotlin/UiView.kt', true],
          ['kotlin/parser-tests/build.gradle.kts', true],
          ['kotlin/gradle/libs.versions.toml', true],
          ['examples/kotlin/Main.kt', true],
          ['native/parity/text-fixtures.json', true],
          ['docs/spec/parser-vectors.json', true],
          ['packages/ui-tokens/tests/golden/Tokens.kt', true],
          ['docs/case-studies/issue-1/samples/document.lino', true],
          ['kotlin/gradle/wrapper/gradle-wrapper.properties', true],
          ['.github/workflows/kotlin-quality.yml', true],
          ['packages/ui-core/src/index.js', false],
          ['packages/ui-kotlin-extra/src/index.js', false],
        ]) {
          const beforeSha = git('rev-parse', 'HEAD');
          commit(path);
          expect(
            planKotlinChecks({
              cwd,
              projectDirectory: 'kotlin',
              additionalPaths,
              eventName: 'push',
              beforeSha,
            })
          ).toEqual(expected);
        }

        const base = git('rev-parse', 'HEAD');
        git('switch', '-qc', 'pr');
        commit('docs/spec/vocabulary.lino');
        git('switch', '-q', 'main');
        commit('packages/ui-core/src/other.js');
        git('merge', '--no-ff', '-qm', 'test merge', 'pr');
        const config = { cwd, projectDirectory: 'kotlin', additionalPaths };
        expect(planKotlinChecks({ ...config, eventName: 'pull_request' })).toBe(
          true
        );
        expect(
          planKotlinChecks({
            ...config,
            eventName: 'merge_group',
            beforeSha: base,
          })
        ).toBe(true);
        git('switch', '-qc', 'js-pr');
        commit('packages/ui-core/src/js-only.js');
        git('switch', '-q', 'main');
        commit('docs/spec/only-on-base.lino');
        git('merge', '--no-ff', '-qm', 'test JS-only merge', 'js-pr');
        expect(planKotlinChecks({ ...config, eventName: 'pull_request' })).toBe(
          false
        );

        expect(
          planKotlinChecks({ ...config, eventName: 'workflow_dispatch' })
        ).toBe(true);
        expect(
          planKotlinChecks({
            ...config,
            eventName: 'push',
            beforeSha: '0'.repeat(40),
          })
        ).toBe(true);
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    }
  );
});

itUnless(sandboxed, noPosixShell)(
  'retries Gradle plugin lookup failures only, up to three attempts',
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'ui-gradle-'));
    const script = join(process.cwd(), 'kotlin/scripts/gradle-check.sh');
    function run(message, succeedOn, trace = '0', verbose = '0') {
      writeFileSync(join(cwd, 'attempts'), '');
      const result = spawnSync(
        'bash',
        [script, ':parser-tests:testAndroidHostTest'],
        {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${cwd}:${process.env.PATH}`,
            message,
            succeedOn,
            script,
            GRADLE_DEPRECATION_TRACE: trace,
            GRADLE_RESOLUTION_VERBOSE: verbose,
          },
        }
      );
      return [result.status, readFileSync(join(cwd, 'attempts'), 'utf8')];
    }
    try {
      writeFileSync(join(cwd, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      writeFileSync(
        join(cwd, 'gradlew'),
        `#!/bin/sh
flags="--no-daemon --console=plain --warning-mode all --init-script $(dirname "$script")/kotlin-plugins.init.gradle.kts"
if [ "$(cat attempts)" = x ]; then
  flags="$flags --init-script $(dirname "$script")/alternate-central.init.gradle.kts"
fi
if [ "$GRADLE_DEPRECATION_TRACE" = 1 ]; then flags="$flags -Dorg.gradle.deprecation.trace=true"; fi
if [ "$GRADLE_RESOLUTION_VERBOSE" = 1 ]; then flags="$flags --info --stacktrace"; fi
[ "$*" = "$flags :parser-tests:testAndroidHostTest" ] || exit 2
printf x >> attempts
[ "$(cat attempts)" = "$succeedOn" ] && exit 0
echo "$message" >&2
exit 7
`,
        { mode: 0o755 }
      );
      const lookup =
        "- Plugin Repositories (could not resolve plugin artifact 'plugin:2.4.21')";
      expect(run(lookup, 'x', '1')).toEqual([0, 'x']);
      expect(run(lookup, 'xx', '0', '1')).toEqual([0, 'xx']);
      expect(run(lookup, 'xx')).toEqual([0, 'xx']);
      expect(run(lookup, 'never')).toEqual([7, 'xxx']);
      expect(run('There were failing tests', 'xx')).toEqual([7, 'x']);
      expect(run(`> Task :build\n${lookup}`, 'xx')).toEqual([7, 'x']);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);

itUnless(sandboxed)(
  'uses plugin recovery before staging and when building the Kotlin consumer',
  () => {
    for (const name of ['kotlin-quality', 'publish-kotlin']) {
      const file = readFileSync(`.github/workflows/${name}.yml`, 'utf8');
      expect(file).toContain(
        'bash ../../kotlin/scripts/gradle-check.sh --no-configuration-cache'
      );
      expect(file).not.toContain('gradlew --no-daemon');
      if (name === 'kotlin-quality') {
        expect(file).toContain('--max-workers=1 -p ../../examples/kotlin');
      }
    }
  }
);

itUnless(sandboxed)(
  'resolves the corrected Node reporter in the generated Kotlin test workspace',
  () => {
    const { packages } = JSON.parse(
      readFileSync('kotlin/kotlin-js-store/package-lock.json', 'utf8')
    );
    const helper = 'kotlin-web-helpers';
    const pinned =
      packages['packages/ui-kotlin-checks-parser-tests-test'].devDependencies[
        helper
      ];
    expect(pinned).toBe('3.5.4');
    expect(packages[`node_modules/${helper}`].version).toBe(pinned);
  }
);

itUnless(sandboxed)(
  'keeps Kotlin plugin and dependency lookup independent of Google Maven',
  () => {
    for (const project of ['kotlin', 'packages/ui-kotlin', 'examples/kotlin']) {
      const settings = readFileSync(
        join(project, 'settings.gradle.kts'),
        'utf8'
      );
      const blocks = settings
        .split(/(?:pluginManagement|dependencyResolutionManagement) \{/)
        .slice(1);
      expect(blocks.length).toBe(2);
      for (const block of blocks) {
        expect(block).toContain('mavenCentral()');
        expect(block).toContain(
          'google { content { excludeGroupAndSubgroups("org.jetbrains") } }'
        );
      }
    }
  }
);

itUnless(sandboxed)(
  'links the parser fixture model on iOS within the hosted CPU count',
  () => {
    const src = 'kotlin/parser-tests/src';
    const model = 'kotlin/io/github/linkfoundation/linksnotation/Case.kt';
    expect(readFileSync(join(src, 'commonMain', model), 'utf8')).toContain(
      'internal data class Case('
    );
    const quality = readFileSync(
      '.github/workflows/kotlin-quality.yml',
      'utf8'
    );
    expect(quality).toContain(
      '-Pkotlin.native.parallelThreads=2 :parser-tests:iosSimulatorArm64Test'
    );
  }
);

itUnless(sandboxed, noPosixShell)(
  'requires an executed suite per Kotlin target after a successful build',
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'ui-kotlin-summary-'));
    const script = join(process.cwd(), 'kotlin/scripts/test-summary.sh');
    function report(target, tests, skipped = 0, failures = 0) {
      const dir = join(cwd, 'build/test-results', target);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'TEST-case.xml'),
        `<testsuite tests="${tests}" skipped="${skipped}" failures="${failures}" errors="0"/>\n`
      );
    }
    function run(status = 'success') {
      return spawnSync('sh', [script, 'jvmTest', 'jsNodeTest'], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, TEST_JOB_STATUS: status },
      });
    }
    try {
      expect(run().status).toBe(1);
      expect(run('failure').status).toBe(0);
      report('jvmTest', 1);
      expect(run().status).toBe(1);
      expect(run('failure').stdout).toContain('jvmTest: 1 tests');
      report('jsNodeTest', 0);
      expect(run().status).toBe(1);
      report('jsNodeTest', 1, 1);
      expect(run().status).toBe(1);
      report('jsNodeTest', 1, 0, 1);
      expect(run().status).toBe(1);
      report('jsNodeTest', 2);
      expect(run().status).toBe(0);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);
