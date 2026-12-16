/**
 * doublets-web's `UnitedLinks` (https://github.com/linksplatform/doublets-web,
 * Unlicense) as a ui-links storage. doublets-web already has this interface;
 * the adapter turns plain queries into its `Link` class, hands out plain
 * links and throws `LinksError` for missing links. doublets-web is not a
 * dependency: pass its module, or let `openDoubletsWebLinks` import it.
 */

import { ANY, BREAK, CONTINUE, constants } from './constants.js';
import { withAddressIndex } from './address-index.js';
import {
  checkParts,
  isNumericAddress,
  linkOf,
  normalizeQuery,
  notFound,
} from './links.js';

/**
 * Wrap a doublets-web `UnitedLinks`.
 * @param {{ Link: new (id: number, source: number, target: number) => any }} module
 * @param {any} united  a `UnitedLinks`
 */
const addressViews = new WeakMap();

export function fromDoubletsWeb(
  module,
  united,
  { namedAddresses = false } = {}
) {
  if (namedAddresses) {
    if (!addressViews.has(united)) {
      const indexed = withAddressIndex(fromDoubletsWeb(module, united));
      addressViews.set(united, Object.assign(indexed, { united }));
    }
    return addressViews.get(united);
  }
  const toQuery = (query) => {
    const q = normalizeQuery(query);
    if ([q.id, q.from_id, q.to_id].some((id) => typeof id === 'string')) {
      return null;
    }
    return new module.Link(q.id, q.from_id, q.to_id);
  };
  const has = (id) =>
    Number.isSafeInteger(id) &&
    id > 0 &&
    united.count(new module.Link(id, ANY, ANY)) > 0;
  return {
    constants,
    united,
    create: () => united.create(),
    update(id, source, target) {
      if (!has(id)) {
        throw notFound(id);
      }
      checkParts(source, target, isNumericAddress);
      return united.update(id, source, target);
    },
    delete(id) {
      if (!has(id)) {
        throw notFound(id);
      }
      return united.delete(id);
    },
    count(query) {
      const q = toQuery(query);
      return q ? united.count(q) : 0;
    },
    each(handler, query) {
      const q = toQuery(query);
      if (!q) {
        return CONTINUE;
      }
      const result = united.each(
        (link) =>
          handler(linkOf(link.id, link.from_id, link.to_id)) === BREAK
            ? BREAK
            : CONTINUE,
        q
      );
      return result === BREAK ? BREAK : CONTINUE;
    },
  };
}

/**
 * Load doublets-web and open an empty storage.
 * @param {() => Promise<any>} [load]  default: `() => import('doublets-web')`
 */
export async function openDoubletsWebLinks(
  load = () => import('doublets-web'),
  options
) {
  const module = await load();
  return fromDoubletsWeb(
    module,
    new module.UnitedLinks(new module.LinksConstants()),
    options
  );
}
