/** Map public references to private slots on storage with integer endpoints. */
import { ANY, BREAK, CONTINUE } from './constants.js';
import {
  addressParts,
  allLinks,
  checkAddressParts,
  decorate,
  isAddress,
  LinksError,
  linkOf,
  normalizeQuery,
  notFound,
} from './links.js';

export function withAddressIndex(storage) {
  const slots = new Map();
  const ids = new Map();
  const active = new Set();
  const free = [];
  let next = 1;
  const rows = allLinks(storage);
  for (const { id } of rows) {
    active.add(id);
    slots.set(id, id);
    ids.set(id, id);
  }
  const index = (id) => {
    if (id === 0 || id === ANY) {
      return id;
    }
    if (!slots.has(id)) {
      // Reusing a backend slot must never change the meaning of an old end.
      const slot = storage.create();
      slots.set(id, slot);
      ids.set(slot, id);
    }
    return slots.get(id);
  };
  const each = (handler, query) => {
    const { id, from_id, to_id } = normalizeQuery(query);
    const parts = [id, from_id, to_id].map((part) =>
      part === 0 || part === ANY ? part : slots.get(part)
    );
    if (parts.includes(undefined)) {
      return CONTINUE;
    }
    return storage.each((link) => {
      const logical = ids.get(link.id);
      if (!active.has(logical)) {
        return CONTINUE;
      }
      return handler(
        linkOf(logical, ids.get(link.from_id) ?? 0, ids.get(link.to_id) ?? 0)
      ) === BREAK
        ? BREAK
        : CONTINUE;
    }, parts);
  };
  const update = (id, source, target) => {
    checkAddressParts(id, source, target);
    storage.update(index(id), index(source), index(target));
    return id;
  };
  for (const { id, from_id, to_id } of rows) {
    if ((from_id && !active.has(from_id)) || (to_id && !active.has(to_id))) {
      update(id, from_id, to_id);
    }
  }
  const createAt = (id) => {
    if (!isAddress(id)) {
      throw new LinksError('bad-reference', `Not a link address: ${id}`);
    }
    if (active.has(id)) {
      throw new LinksError('exists', `Link ${id} exists`);
    }
    update(id, ...addressParts(id));
    active.add(id);
    return id;
  };
  return decorate(storage, {
    namedAddresses: true,
    createAt,
    create() {
      while (free.length > 0) {
        const id = free.pop();
        if (!active.has(id)) {
          return createAt(id);
        }
      }
      while (active.has(next)) {
        next++;
      }
      return createAt(next++);
    },
    update(id, source, target) {
      if (!active.has(id)) {
        throw notFound(id);
      }
      return update(id, source, target);
    },
    delete(id) {
      if (!active.has(id)) {
        throw notFound(id);
      }
      storage.update(index(id), 0, 0);
      active.delete(id);
      if (typeof id === 'number' && id < next) {
        free.push(id);
      }
      return id;
    },
    count(query) {
      let count = 0;
      each(() => {
        count++;
        return CONTINUE;
      }, query);
      return count;
    },
    each,
  });
}
