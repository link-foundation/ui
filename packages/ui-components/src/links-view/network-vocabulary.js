import { defaultVocabulary, loadVocabulary } from '@link-foundation/ui-core';
import { NETWORK_VOCABULARY_TEXT } from './network-vocabulary-text.js';

/** Extend the UI dialect explicitly, without mutating the shared vocabulary. */
export function networkVocabulary() {
  const base = defaultVocabulary();
  const extension = loadVocabulary(NETWORK_VOCABULARY_TEXT);
  return { ...base, kinds: new Map([...base.kinds, ...extension.kinds]) };
}
