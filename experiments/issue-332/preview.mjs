import {
  createNetworkEditorProvider,
  networkOptionsToLino,
} from '@link-foundation/ui/components/links-view';
import { decode } from '../../packages/ui-components/src/links-view/configurations.js';

console.log(
  '<meta charset=utf-8><style>body{display:flex;gap:16px;background:white;color:#121822;font:16px sans-serif}svg{display:block;width:240px;height:240px}</style>'
);
for (const [code, order] of [
  ['21442431', [1, 2, 3, 4]],
  ['023002556206', [2, 1, 4, 3, 6, 5]],
]) {
  const n = order.length;
  const placeLinks = () =>
    order.map((_, i) => {
      const a =
        (77 * Math.PI) / 180 -
        (n === 4 ? (3 * Math.PI) / 4 : Math.PI / 2) +
        (order.indexOf(i + 1) * 2 * Math.PI) / n;
      const out = [Math.cos(a), Math.sin(a)];
      return { at: out.map((v) => v * (0.5 / Math.sin(Math.PI / n))), out };
    });
  const provider = createNetworkEditorProvider({ placeLinks });
  for (const layout of ['circle', 'grid']) {
    const options = networkOptionsToLino({
      geometryProfile: 'legacy',
      layout,
      order,
      bulge: 42,
      rotation: 77,
      angles: 'mirror',
      bendMode: 'rotate',
    });
    const frame = provider.geometry({
      input: { items: decode(code), options },
    });
    console.error(code, layout, frame.curves[n - 3].direction);
    console.log(`<div>${code} · ${layout}${provider.svg({ frame })}</div>`);
  }
}
