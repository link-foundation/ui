import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { CONTROL_KIND_SPECS } from '@link-foundation/ui-components/controls';

test('each public control import exposes its catalog renderer', async () => {
  for (const [kind, spec] of Object.entries(CONTROL_KIND_SPECS)) {
    const entry = await import(
      `@link-foundation/ui-components/controls/${kind}`
    );
    const name = kind.replaceAll('-', '_').toUpperCase() + '_KIND';
    assert.equal(entry[name], spec, kind);
  }
});

test('the progress bundle emits no other control renderer', async () => {
  const { metafile } = await build({
    stdin: {
      contents:
        "export { PROGRESS_KIND } from '@link-foundation/ui-components/controls/progress';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    metafile: true,
    external: ['doublets-web'],
  });
  const [{ inputs }] = Object.values(metafile.outputs);
  const emitted = Object.keys(inputs).filter(
    (path) => inputs[path].bytesInOutput > 0
  );
  for (const kind of Object.keys(CONTROL_KIND_SPECS)) {
    assert.equal(
      emitted.some((path) => path.endsWith(`/controls/${kind}.js`)),
      kind === 'progress',
      kind
    );
  }
});
