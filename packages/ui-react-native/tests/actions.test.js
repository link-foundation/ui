import { describe, it } from 'test-anywhere';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { createRoot } from 'test-renderer';
import { UiProvider, useUiAction } from '@link-foundation/ui-react/hooks';
import { createStore } from '@link-foundation/ui-store';
import { UiNativeView } from './fake-primitives.js';

describe('native actions', () => {
  it('dispatches the F16 detail and never evaluates action data', async () => {
    const details = [],
      handled = [];
    let executed = false;
    globalThis.alert = () => {
      executed = true;
    };
    const root = createRoot();
    await act(() => {
      root.render(
        createElement(UiNativeView, {
          source:
            "ok: button (label OK) (on press (navigate home) (emit save 'alert(1)'))",
          onAction: (detail) => details.push(detail),
          actions: {
            navigate: (detail) => handled.push(detail),
            save: (detail) => handled.push(detail),
          },
        })
      );
    });
    await act(() =>
      root.container
        .queryAll((node) => node.type === 'Pressable')[0]
        .props.onPress({ nativeEvent: {} })
    );
    assert.deepEqual(details[0], {
      source: 'ok',
      event: 'press',
      action: ['navigate', 'home'],
    });
    assert.deepEqual(handled, details);
    assert.equal(executed, false);
    delete globalThis.alert;
    await act(() => root.unmount());
  });
  it('uses provider and hook actions and ignores disabled presses', async () => {
    const store = createStore({
      text: 'ok: button (label OK) (on press (emit save))',
    });
    let calls = 0;
    function Host() {
      useUiAction('save', () => calls++);
      return createElement(UiNativeView, {});
    }
    const root = createRoot();
    await act(() => {
      root.render(createElement(UiProvider, { store }, createElement(Host)));
    });
    await act(() =>
      root.container
        .queryAll((node) => node.type === 'Pressable')[0]
        .props.onPress()
    );
    assert.equal(calls, 1);
    await act(() => store.setProp('ok', 'disabled', ['true']));
    await act(() =>
      root.container
        .queryAll((node) => node.type === 'Pressable')[0]
        .props.onPress()
    );
    assert.equal(calls, 1);
    await act(() => root.unmount());
  });
});
