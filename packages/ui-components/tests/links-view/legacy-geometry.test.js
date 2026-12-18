import { createHash } from 'node:crypto';
import { count, codeAt, decode } from '../../src/links-view/configurations.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createNetworkEditorProvider } from '../../src/links-view/network-editor/provider.js';
import {
  fromParams,
  toParams,
  toOptions,
  fromOptions,
  optionAvailable,
  networkOptionSchema,
} from '../../src/links-view/network-editor/options.js';
import {
  doubletGeometry,
  doubletOptionAvailability,
  doubletToSvg,
} from '../../src/links-view/doublet.js';

const provider = createNetworkEditorProvider({ Worker: undefined });
function bookmark(code, query = '') {
  const items = decode(code);
  const options = fromParams(`code=${code}&${query}`, { legacy: true });
  return { items, options: toOptions(fromParams(toParams(options))) };
}
const preview = (input) => provider.geometry({ input });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

it('places 2211 horizontally before rotation and preserves modern layout', () => {
  const input = bookmark('2211');
  const frame = preview(input);
  frame.curves.forEach(({ middle }, i) => {
    near(middle.x, 20 + 60 * i);
    near(middle.y, 50);
  });
  assert.equal(frame.transform[0], 60);
  for (const options of ['', bookmark('2211', 'rotation=90').options]) {
    assert.deepEqual(
      preview({ ...input, options }).curves.map((c) => c.middle.y),
      [20, 80]
    );
  }
});
it('rotates each fixed loop handle independently around the middle', () => {
  const handles = (q) => preview(bookmark('11', q)).layoutCurves[0].path;
  const base = handles('');
  const left = handles('sourceAngle=90'),
    right = handles('targetAngle=90');
  assert.deepEqual(left[1], base[1]);
  assert.deepEqual(right[0], base[0]);
  near(left[0].c1.x, 1.25 * Math.cos((195 * Math.PI) / 180));
  near(right[1].c2.y, 1.25 * Math.sin((15 * Math.PI) / 180));
  assert.deepEqual(handles('angles=mirror&targetAngle=90'), base);
  for (const [code, expected] of [
    ['11', [true, true]],
    ['01', [false, true]],
    ['10', [true, false]],
    ['00', [false, false]],
  ]) {
    const { items, options } = bookmark(code);
    const available = doubletOptionAvailability(
      items,
      'geometryProfile legacy'
    );
    for (const [i, key] of ['sourceAngle', 'targetAngle'].entries()) {
      assert.equal(available[key], expected[i]);
      assert.equal(
        optionAvailable(
          networkOptionSchema.find((f) => f.key === key),
          items,
          fromOptions(options)
        ),
        expected[i]
      );
    }
  }
});
it('fits free ends without reference gaps and rotates their endpoints with turns', () => {
  const curve = preview(bookmark('00')).curves[0];
  near(curve.path[0].p0.x, 9);
  near(curve.visible[0].p0.x, 9);
  near(curve.path[1].p3.x, 91);
  const turned = preview(bookmark('00', 'turns=90+0')).layoutCurves[0];
  near(turned.path[0].p0.y, -0.9);
});
it('keeps gallery and URL geometry through glyph sizing, solve and SVG export', async () => {
  for (const code of [
    '00',
    '11',
    '0120',
    '0201',
    '2211',
    '233112',
    '23413412',
  ]) {
    const input = bookmark(code, 'palette=print&solveRange=5&passes=1');
    const frame = preview(input);
    assert.equal(frame.options.geometryProfile, 'legacy');
    const svg = provider.svg({ frame });
    assert.equal(
      doubletToSvg(frame, { width: 96, height: 96 }),
      svg.replace('width="2048" height="2048"', 'width="96" height="96"')
    );
    const solved = await provider.solve({ input, frame });
    const restored = preview({ ...input, options: solved.options });
    assert.equal(restored.options.geometryProfile, 'legacy');
    assert.deepEqual(restored.curves, solved.frame.curves);
    assert.equal(provider.svg({ frame: restored }), provider.svg(solved));
  }
});

// konard/konard.github.io experiments/issue-21-baseline.mjs samples every
// 1–3 link code and 512 evenly spaced 4-link codes. Hash the published
// glyphCurves segments at four decimals to ignore SVG markup and roundoff.
it('matches published gallery cubics across all 4693 baseline networks', () => {
  const expected = [
    '223d8deeca31585d0be783228108c7bc8d40098c26fc92cc01a5045069397430',
    '9349bd1af373a214bf65eed1a456dc71efed021af9b4fbc995f4074c1ca49d8b',
    '2f178cb124f01fbf5af3411dec8e2ebf9db1cf2a40171f0087f1ed88fde56c59',
    '5a736de3b9dbb7f9a0933a189d3c5269fe959873722558d4d44da18cf0f498b7',
  ];
  const options = `geometryProfile legacy
bendMode rotate
bulge 20
tension 0.38
angles mirror
gaps 0.07 0.07 0 0`;
  for (const n of [1, 2, 3, 4]) {
    const total = Number(count(n)),
      size = n === 4 ? 512 : total;
    const hash = createHash('sha256');
    for (let i = 0; i < size; i++) {
      const code = codeAt(n, Math.floor((i * (total - 1)) / (size - 1)));
      const { curves } = doubletGeometry(decode(code), options);
      const points = curves.flatMap((c) =>
        c.path.flatMap(({ p0, c1, c2, p3 }) => [p0, c1, c2, p3])
      );
      hash.update(
        JSON.stringify(
          points.flatMap(({ x, y }) => [
            Math.round(x * 1e4 + 1e-6),
            Math.round(y * 1e4 + 1e-6),
          ])
        )
      );
    }
    assert.equal(hash.digest('hex'), expected[n - 1]);
  }
});

it('keeps opposite square tangents aligned when rotated through a projection tie', () => {
  const { curves } = preview(bookmark('33001100', 'rotation=5'));
  for (const i of [0, 2]) {
    near(curves[i].direction.x, Math.cos((-40 * Math.PI) / 180));
    near(curves[i].direction.y, Math.sin((-40 * Math.PI) / 180));
  }
});
