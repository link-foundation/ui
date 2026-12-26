import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

test('bundling indexAt loads only the virtual range module', async () => {
  const { metafile } = await build({
    stdin: {
      contents:
        "export { indexAt } from '@link-foundation/ui/components/data/virtual-range';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    metafile: true,
    write: false,
  });
  const inputs = Object.keys(metafile.inputs).filter(
    (path) => path !== '<stdin>'
  );
  assert.equal(inputs.length, 1);
  assert.match(inputs[0], /\/data\/virtual-range\.js$/);
});
