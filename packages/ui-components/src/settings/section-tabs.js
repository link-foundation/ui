import { matchesCondition } from './conditions.js';
import { availableTabs, selectedTab } from './panel-model.js';

/** Index among visible tabs. Leave unrelated keys to the browser. */
export function nextTabIndex(key, current, count) {
  if (!count) {
    return undefined;
  }
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (current + count - 1) % count;
    case 'ArrowRight':
    case 'ArrowDown':
      return (current + 1) % count;
    default:
      return undefined;
  }
}

/** ARIA tabs with automatic activation and roving keyboard focus. */
export function tabBar(
  context,
  parent,
  labels,
  choose,
  id,
  { label, shared = false }
) {
  const { node, button } = context;
  const bar = node('div', undefined, parent);
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', label);
  const sharedPanel = shared ? node('div', undefined, parent) : null;
  const entries = labels.map((value, index) => {
    const tab = button(value, () => choose(value), bar);
    tab.dataset.tab = value;
    tab.id = `${id}-tab-${index}`;
    tab.setAttribute('role', 'tab');
    const panel = sharedPanel ?? node('div', undefined, parent);
    panel.id = shared ? `${id}-panel` : `${id}-panel-${index}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.setAttribute('aria-controls', panel.id);
    tab.addEventListener('keydown', (event) => {
      const visible = entries.filter((e) => !e.tab.hidden);
      const current = visible.findIndex((e) => e.tab === tab);
      const next = nextTabIndex(event.key, current, visible.length);
      if (next !== undefined) {
        event.preventDefault();
        choose(visible[next].value);
        visible[next].tab.focus();
      }
    });
    return { value, tab, panel };
  });
  return {
    bar,
    entries,
    sharedPanel,
    update(active, available = labels) {
      for (const entry of entries) {
        entry.tab.hidden = !available.includes(entry.value);
        const selected = !entry.tab.hidden && entry.value === active;
        entry.tab.setAttribute('aria-selected', String(selected));
        entry.tab.tabIndex = selected ? 0 : -1;
        if (!shared) {
          entry.panel.hidden = !selected || entry.tab.hidden;
        }
        if (shared && selected) {
          sharedPanel.setAttribute('aria-labelledby', entry.tab.id);
        }
      }
    },
  };
}

export function sectionChrome(context, section, group) {
  const { id, setTab, setSectionLevel, messages } = context;
  const key = `${id}-section-${section.id}`;
  const levels = section.levels?.length
    ? tabBar(
        context,
        group,
        section.levels,
        (level) => setSectionLevel(section.id, level),
        `${key}-levels`,
        {
          label: messages.text('levels', {
            label: section.label ?? section.id,
          }),
          shared: true,
        }
      )
    : null;
  // Level panels own the level preview; fields retain their identity outside these panels.
  const tabs = section.tabs?.length
    ? tabBar(
        context,
        levels?.sharedPanel ?? group,
        section.tabs,
        (tab) => setTab(section.id, tab),
        key,
        { label: messages.text('tabs', { label: section.label ?? section.id }) }
      )
    : null;
  const preview = mountSectionPreview(
    context,
    section,
    levels?.sharedPanel ?? group
  );
  return {
    tabs,
    levels,
    preview,
    section,
    content: levels?.sharedPanel ?? group,
  };
}

export function refreshSection(chrome, state, context) {
  const { section, tabs, levels, preview } = chrome;
  const { values, shown, level, sectionLevels, selectedTabs, query } = state;
  const activeLevel = sectionLevels[section.id] ?? level ?? section.levels?.[0];
  if (tabs) {
    const available = availableTabs(section, values, {
      level: activeLevel,
      query,
    });
    const active = selectedTab(section, selectedTabs, available);
    selectedTabs[section.id] = active;
    tabs.update(active, available);
    tabs.bar.hidden = available.length === 0;
    tabs.bar.setAttribute(
      'aria-label',
      context.messages.text('tabs', { label: section.label ?? section.id })
    );
  }
  if (levels) {
    levels.update(activeLevel);
    for (const entry of levels.entries) {
      const owns = section.fields.some(
        (field) =>
          [].concat(field.props.level).includes(entry.value) &&
          matchesCondition(field.props['visible-when'], values) &&
          values[field.key] !== null
      );
      entry.tab.toggleAttribute('data-owned', owns);
      entry.tab.setAttribute(
        'aria-label',
        `${entry.value}${owns ? `: ${context.messages.text('levelOwned')}` : ''}`
      );
    }
  }
  renderIndicators(chrome, context, activeLevel, shown);
  preview?.update?.(shown, section, activeLevel);
  chrome.presets?.update(values);
}

function renderIndicators(chrome, { options }, activeLevel, values) {
  const { section, summary, tabs, levels } = chrome;
  if (options.renderSection) {
    summary.replaceChildren(
      options.renderSection({ section, values, level: activeLevel }) ??
        section.label ??
        section.id
    );
  }
  for (const [kind, bar] of [
    ['tab', tabs],
    ['level', levels],
  ]) {
    for (const { tab, value } of bar?.entries ?? []) {
      if (options.renderTab) {
        tab.replaceChildren(
          options.renderTab({
            section,
            kind,
            value,
            selected: tab.getAttribute('aria-selected') === 'true',
            owned: tab.hasAttribute('data-owned'),
          }) ?? value
        );
        if (kind === 'tab') {
          tab.setAttribute('aria-label', value);
        }
      }
    }
  }
}

function mountSectionPreview(context, section, parent) {
  if (!section.preview) {
    return undefined;
  }
  const container = context.node('div', undefined, parent);
  container.className = 'settings-sticky-preview';
  return context.options.mountPreview?.({
    container,
    section,
    values: context.getValues(),
    level: section.levels?.[0],
  });
}
