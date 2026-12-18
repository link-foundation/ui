import { fieldVisible } from './conditions.js';
import {
  activePreset,
  countCustomized,
  merge,
} from '@link-foundation/ui-settings';

function matchesQuery(field, section, needle) {
  return [field.key, field.label, field.description, section.label]
    .join(' ')
    .toLocaleLowerCase()
    .includes(needle);
}

export function availableTabs(section, values, options) {
  const needle = options.query?.trim().toLocaleLowerCase() ?? '';
  return (section.tabs ?? []).filter((tab) =>
    section.fields.some(
      (field) =>
        field.props.tab === tab &&
        fieldVisible(
          field,
          values,
          { ...options, tabs: { [section.id]: tab } },
          section
        ) &&
        matchesQuery(field, section, needle)
    )
  );
}

export function selectedTab(section, tabs, available) {
  const wanted = tabs?.[section.id] ?? section.tabs?.[0];
  return available.includes(wanted) ? wanted : available[0];
}

/** Pure section/search model. Equality and validation belong to ui-settings.
 * @param {import('@link-foundation/ui-settings').SettingsSchema} schema
 * @param {Record<string, unknown>} values
 * @param {{ query?: string }} [options]
 */
export function buildPanelModel(schema, values, options = {}) {
  const { query = '', includeAll = false } = options;
  const all = merge(schema, values, undefined).values;
  const needle = query.trim().toLocaleLowerCase();
  const visible = panelSections(schema).filter((section) => {
    const available = includeAll ? [] : availableTabs(section, all, options);
    const tab = selectedTab(section, options.tabs, available);
    const scope = { ...options, tabs: { [section.id]: tab } };
    section.fields = section.fields.filter(
      (field) =>
        matchesQuery(field, section, needle) &&
        (includeAll || fieldVisible(field, all, scope, section))
    );
    return section.fields.length;
  });
  return {
    sections: visible,
    visibleCount: visible.reduce((n, s) => n + s.fields.length, 0),
    changedCount: countCustomized(schema, all),
    activePreset: activePreset(schema, all) ?? undefined,
  };
}

function panelSections(schema) {
  const sections = new Map(
    schema.sections.map((s) => [s.id, { ...s, fields: [] }])
  );
  for (const field of schema.fields.values()) {
    const id = field.section ?? '';
    if (!sections.has(id)) {
      sections.set(id, { id, label: id || 'General', fields: [] });
    }
    sections.get(id).fields.push(field);
  }
  return [...sections.values()];
}

/** Enumerate destinations independently of the current selection and filter. */
export function findPanelTargets(
  schema,
  values,
  { query, translate = (text) => text, available = () => true }
) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) {
    return [];
  }
  const all = merge(schema, values, undefined).values;
  const targets = [];
  for (const section of panelSections(schema)) {
    for (const field of section.fields) {
      const { key, props } = field;
      const tab = props.tab;
      const levels = fieldLevels(section, props);
      for (const level of levels) {
        const scope = { level, tabs: { [section.id]: tab } };
        const target = { key, field, section: section.id, tab, level };
        if (
          !fieldVisible(field, all, scope, section) ||
          !available({ ...target, values: all })
        ) {
          continue;
        }
        const labels = targetLabels(target, section, translate);
        const label = Object.values(labels).filter(Boolean).join(' · ');
        if (
          [key, label, field.label, section.label, tab, level].some((text) =>
            text?.toLocaleLowerCase().includes(needle)
          )
        ) {
          targets.push({ ...target, label, labels });
        }
      }
    }
  }
  return targets;
}

function fieldLevels(section, { tab, level }) {
  if (tab && section.tabs?.length && !section.tabs.includes(tab)) {
    return [];
  }
  return section.levels?.length
    ? section.levels
    : [].concat(level ?? section.level);
}

function targetLabels(target, section, translate) {
  const { key, field, level, tab } = target;
  return {
    section: translate(section.label ?? section.id, 'section', target),
    level: level && translate(level, 'level', target),
    tab: tab && translate(tab, 'tab', target),
    field: translate(field.label ?? key, 'field', target),
  };
}
