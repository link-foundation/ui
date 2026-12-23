import { createRovingTabindex } from '../a11y/roving.js';
import { choiceLabels } from '../settings/choice-labels.js';
import { idOf, make } from './dom.js';
import { showPanel } from './tab-group.js';

/** The host commits requested changes with select(), including route changes. */
export function createWorkspaceTabs({
  tabs,
  selected,
  label,
  dir,
  onChange,
  document: doc = globalThis.document,
}) {
  const ids = tabs.map((tab) => tab.id);
  if (!ids.includes(selected) || new Set(ids).size !== ids.length) {
    throw new RangeError(
      'Workspace tabs need unique ids and a valid selection'
    );
  }
  const element = make(doc, 'div', {
    class: 'ui-workspace-tabs',
    role: 'tablist',
    'aria-label': label,
    dir,
  });
  const buttons = tabs.map((tab) => {
    const button = make(doc, 'button', {
      type: 'button',
      role: 'tab',
      'aria-controls': idOf(tab.panel, 'ui-workspace-panel'),
    });
    idOf(button, 'ui-workspace-tab');
    if (tab.icon) {
      tab.icon.setAttribute('aria-hidden', 'true');
      button.append(tab.icon);
    }
    button.append(make(doc, 'span', {}, tab.label));
    element.append(button);
    return button;
  });
  const roving = createRovingTabindex(buttons, {
    rtl: (dir ?? doc.documentElement.dir) === 'rtl',
  });
  let current;
  function select(id) {
    const index = ids.indexOf(id);
    if (index < 0) {
      return false;
    }
    current = index;
    roving.select(index);
    buttons.forEach((button, i) => {
      button.setAttribute('aria-selected', String(index === i));
      showPanel(tabs[i].panel, button.id, index === i);
    });
    return true;
  }
  function request(index) {
    if (index !== current) {
      onChange(ids[index]);
    }
  }
  function keydown(event) {
    if (roving.handleKeyDown(event)) {
      const next = roving.index;
      // Keep the committed stop even if the host defers or declines the request.
      roving.select(current);
      request(next);
    }
  }
  function click(event) {
    const index = buttons.findIndex((button) => button.contains(event.target));
    if (index >= 0) {
      request(index);
    }
  }
  select(selected);
  element.addEventListener('keydown', keydown);
  element.addEventListener('click', click);
  return {
    element,
    select,
    destroy() {
      element.removeEventListener('keydown', keydown);
      element.removeEventListener('click', click);
    },
  };
}

/** Project an ordered subset of the panel schema onto native selects. */
export function createSettingsShortcuts(
  schema,
  { keys, target, label, dir, document: doc = globalThis.document }
) {
  const element = make(doc, 'div', {
    class: 'ui-settings-shortcuts',
    role: 'group',
    'aria-label': label,
    dir,
  });
  const controls = keys.map((key) => {
    const field = schema.fields.get(key);
    if (field?.type !== 'choice') {
      throw new TypeError(`Expected a choice setting: ${key}`);
    }
    const wrapper = make(doc, 'label', {}, field.label ?? key);
    const select = make(doc, 'select');
    const labels = choiceLabels(field);
    for (const value of field.options) {
      select.append(make(doc, 'option', { value }, labels.get(value) ?? value));
    }
    wrapper.append(select);
    element.append(wrapper);
    return { select, field };
  });
  function refresh(values = target.values()) {
    for (const { select, field } of controls) {
      select.value = values[field.key] ?? field.default;
    }
  }
  function change(event) {
    const control = controls.find(({ select }) => select === event.target);
    if (control) {
      target.update({ [control.field.key]: control.select.value });
      refresh();
    }
  }
  refresh();
  const unsubscribe = target.subscribe?.(refresh);
  element.addEventListener('change', change);
  return {
    element,
    refresh,
    destroy() {
      unsubscribe?.();
      element.removeEventListener('change', change);
    },
  };
}
