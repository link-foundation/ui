import {
  createNetworkEditorProvider,
  networkOptionsFromParams,
  networkOptionsToLino,
} from '@link-foundation/ui/components/links-view';
import { decode } from '../../packages/ui-components/src/links-view/configurations.js';
const p = createNetworkEditorProvider();
console.log(
  '<meta charset=utf-8><style>body{background:#121822;color:white;font:16px sans-serif;display:flex;gap:12px}svg{display:block;width:220px;height:220px;margin-top:10px}</style>'
);
for (const query of [
  '0201',
  '0201&turns=0+1,0+1',
  '0201&turns=0+-45,0+-45',
  '0012&rotation=77',
  '1122334455',
]) {
  const options = networkOptionsToLino(
    networkOptionsFromParams(`code=${query}`, { legacy: true })
  );
  const frame = p.geometry({
    input: { items: decode(query.split('&')[0]), options },
  });
  console.log(`<div>${query.replace('&', ' · ')}${p.svg({ frame })}</div>`);
}
