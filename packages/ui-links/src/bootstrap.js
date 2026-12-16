/** Install the selected ontology roles, using names as addresses when possible. */
import { ontologyDefinition, valueKindNames } from '@link-foundation/ui-core';
import { ensureCreated, getLink, LinksError } from './links.js';

export function installMarkers(links, names, roles, includeValueKinds = false) {
  if (!names && !links.namedAddresses) {
    throw new LinksError(
      'bad-request',
      'A numeric storage needs a names index for markers'
    );
  }
  const resolve = new Map();
  const markerName = (role) => ontologyDefinition(role)[1];
  const install = (name) => {
    if (resolve.has(name)) {
      return resolve.get(name);
    }
    const known = names ? names.getByName(name) : name;
    const existing = known === null ? null : getLink(links, known);
    const id = existing?.id ?? (names ? links.create() : name);
    resolve.set(name, id);
    if (!existing) {
      ensureCreated(links, id);
      names?.setName(id, name);
    }
    const [source, target] = ontologyDefinition(name).map(install);
    // Migrate only the old self-typed marker to the declared parent.
    if (
      !existing ||
      (existing.from_id === id && existing.to_id === id && source !== id)
    ) {
      links.update(id, source, target);
    }
    return id;
  };
  if (includeValueKinds) {
    ['triplet.pair', 'triplet.nothing', 'value.kind']
      .map(markerName)
      .forEach(install);
    valueKindNames.forEach(install);
  }
  return Object.fromEntries(
    Object.entries(roles).map(([key, role]) => [key, install(markerName(role))])
  );
}
