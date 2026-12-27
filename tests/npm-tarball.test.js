import { it, expect } from 'test-anywhere';
import { readFileSync } from 'node:fs';
import {
  checkNpmTarballSize,
  validatePackReport,
} from '../scripts/check-npm-tarball-size.mjs';

it('requires a complete package report and enforces the compressed budget', () => {
  const pack = {
    name: 'demo',
    size: 10,
    files: [{ path: 'app.js', size: 200 }],
  };
  for (const missing of [
    [],
    null,
    [{}],
    [{ ...pack, files: [] }],
    [{ ...pack, size: 0 }],
  ]) {
    expect(() => validatePackReport(missing)).toThrow();
  }
  expect(validatePackReport([pack], 10)).toEqual([pack]);
  expect(() => validatePackReport([pack], 9)).toThrow(/app.js/);
});

it('keeps prepack output out of the JSON report without disabling lifecycle scripts', () => {
  const reports = checkNpmTarballSize({
    run: (command, args) => {
      expect(command).toBe('npm');
      expect(args).toEqual([
        'pack',
        '--dry-run',
        '--json',
        '--foreground-scripts=false',
      ]);
      return JSON.stringify([
        { name: 'fixture', size: 10, files: [{ path: 'index.js', size: 5 }] },
      ]);
    },
  });
  expect(reports.length).toBe(1);
});

it('checks package size on the merge and before publishing', () => {
  expect(readFileSync('.github/workflows/release.yml', 'utf8')).toContain(
    'node scripts/check-npm-tarball-size.mjs'
  );
  const publish = readFileSync('scripts/publish-to-npm.mjs', 'utf8');
  expect(publish).toMatch(
    /checkNpmTarballSize\(.*[\s\S]*await publishWithRetry\(/
  );
});
