import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';
import {
  defaultVocabulary,
  documentConstraint,
  ontologyDefinition,
  parse,
} from '../src/index.js';
import { ONTOLOGY_TEXT } from '../src/ontology-text.js';
import { ONTOLOGY_BOOTSTRAP_TEXT } from '../src/ontology-bootstrap-text.js';

test('ships the same ontology in LiNo and in the browser module', () => {
  const source = readFileSync(
    new URL('../src/ontology.lino', import.meta.url),
    'utf8'
  );
  assert.equal(ONTOLOGY_TEXT, source.replaceAll('\r\n', '\n'));
  const bootstrap = readFileSync(
    new URL('../src/ontology-bootstrap.lino', import.meta.url),
    'utf8'
  );
  assert.equal(ONTOLOGY_BOOTSTRAP_TEXT, bootstrap.replaceAll('\r\n', '\n'));
  assert.deepEqual(ontologyDefinition('Type'), ['Type', 'Type']);
  assert.deepEqual(ontologyDefinition('Extends'), ['Type', 'Extends']);
  assert.ok(defaultVocabulary().valueKinds.has('boolean'));
  assert.ok(defaultVocabulary().valueKinds.has('any'));
});

test('the token reference rule reports a cycle while ordinary element references remain valid', () => {
  const rule = documentConstraint('token.references');
  const doc = parse(`themeA: theme
  token first
    token second
  token second
    token first
`);
  assert.equal(
    doc.diagnostics.filter(({ code }) => code === rule.code).length,
    2
  );
  assert.equal(
    parse('a: button\n  on press\n    navigate a').diagnostics.length,
    0
  );
});
