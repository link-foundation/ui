import {
  createNetworkEditorProvider,
  networkOptionsFromParams,
  networkOptionsToLino,
} from '@link-foundation/ui-components/links-view';
import { decode } from '../../packages/ui-components/src/links-view/configurations.js';
const p = createNetworkEditorProvider();
console.log(
  '<meta charset=utf-8><style>main{width:800px;padding:12px;flex-wrap:wrap;background:#121822;color:white;font:16px sans-serif;display:flex;gap:12px}svg{display:block;width:220px;height:220px;margin-top:10px}</style><main>'
);
for (const query of [
  '0011&tension=0',
  '0011&layoutAspect=0.45',
  '14441121&rotation=77',
  '0001&bulge=180',
  '0001&bulge=0.0001',
  '000001&rotation=77&sourceAngle=20&targetAngle=45',
]) {
  const options = networkOptionsToLino(
    networkOptionsFromParams(`code=${query}`, { legacy: true })
  );
  const frame = p.geometry({
    input: { items: decode(query.split('&')[0]), options },
  });
  console.log(
    `<div style="width:250px;overflow-wrap:anywhere">${query.replaceAll('&', ' · ')}${p.svg({ frame })}</div>`
  );
}
