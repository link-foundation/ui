// Adapted from lino-i18n 0.5.0 (Unlicense). Keep its key projection and
// escape handling, using ui-core's official Links Notation parser for structure.
import { parseNested } from '@link-foundation/ui/core';
import { expandCompatibilityAliases } from './compatibility.js';

const SELECTOR_SUFFIXES = new Set([
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
  'male',
  'female',
  'neutral',
]);

const LABEL_ALIAS_KEY = 'label';

function setEntry(object, key, value) {
  Object.defineProperty(object, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function unescapeValue(value, quote = '"') {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char !== '\\') {
      result += char;
      continue;
    }
    index += 1;
    const next = value[index];
    if (next === undefined || next === '\\') {
      result += '\\';
    } else if (next === 'n') {
      result += '\n';
    } else if (next === 'r') {
      result += '\r';
    } else if (next === 't') {
      result += '\t';
    } else if (next === quote) {
      result += quote;
    } else {
      result += `\\${next}`;
    }
  }
  return result;
}

function entry(link) {
  const key = link.id ?? link.values[0].id;
  const children = link.id === null ? link.values.slice(1) : link.values;
  return [key, children];
}

function catalogTree(links) {
  const tree = {};
  for (const link of links) {
    const [key, children] = entry(link);
    const value =
      children.length && children.every((child) => !child.values.length)
        ? unescapeValue(children.map((child) => child.id).join(' '))
        : catalogTree(children);
    setEntry(tree, key, value);
  }
  return tree;
}

function parseLocaleTrees(text) {
  return parseNested(text).map((root) => {
    const [locale, children] = entry(root);
    if (children.some((child) => !child.values.length)) {
      throw new Error(`locale root ${locale} cannot have a direct value`);
    }
    return { locale, tree: catalogTree(children) };
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSelectorGroup(value) {
  const entries = Object.entries(value).filter(
    ([key]) => key !== LABEL_ALIAS_KEY
  );
  return (
    entries.length > 0 &&
    entries.every(
      ([key, child]) => SELECTOR_SUFFIXES.has(key) && typeof child === 'string'
    )
  );
}

function labelAliasValue(value) {
  return typeof value[LABEL_ALIAS_KEY] === 'string'
    ? value[LABEL_ALIAS_KEY]
    : undefined;
}

function addLabelAlias(out, base, value) {
  if (!Object.prototype.hasOwnProperty.call(out, base)) {
    setEntry(out, base, value);
  }
}

function flattenTree(tree, pathParts = [], out = {}) {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') {
      setEntry(out, [...pathParts, key].join('.'), value);
      continue;
    }
    if (!isPlainObject(value)) {
      continue;
    }

    const nextPath = [...pathParts, key];
    const base = nextPath.join('.');
    const labelValue = labelAliasValue(value);
    if (isSelectorGroup(value)) {
      if (labelValue !== undefined) {
        setEntry(out, `${base}.${LABEL_ALIAS_KEY}`, labelValue);
        addLabelAlias(out, base, labelValue);
      }
      for (const [suffix, child] of Object.entries(value)) {
        if (suffix === LABEL_ALIAS_KEY) {
          continue;
        }
        setEntry(out, `${base}_${suffix}`, child);
      }
      continue;
    }
    flattenTree(value, nextPath, out);
    if (labelValue !== undefined) {
      addLabelAlias(out, base, labelValue);
    }
  }
  return out;
}

// Parse the contents of one `.lino` catalogue. Returns the first
// `{ locale, translations }` pair when the file contains multiple locale
// roots. Use `parseLinoCatalogs` to keep every root.
export function parseLinoCatalog(text, options = {}) {
  const catalogues = parseLinoCatalogs(text, options);
  return catalogues[0] || { locale: null, translations: {} };
}

// Parse every top-level locale block in a `.lino` string.
export function parseLinoCatalogs(text, options = {}) {
  return parseLocaleTrees(text).map(({ locale, tree }) => ({
    locale: locale || null,
    translations: expandCompatibilityAliases(flattenTree(tree), options),
  }));
}

// The public async API converts parse errors to Promise rejections.
// eslint-disable-next-line require-await
export async function loadLocaleFromString(locale, text, options = {}) {
  const parsedCatalogues = parseLinoCatalogs(text, options);
  const parsed = parsedCatalogues.find(
    (catalogue) => catalogue.locale === locale
  ) ||
    parsedCatalogues[0] || { locale: null, translations: {} };
  return {
    locale: locale || parsed.locale,
    translations: parsed.translations,
  };
}
