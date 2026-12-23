import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { URL, pathToFileURL } from 'node:url';

// The npm entry targets bundlers. Load the same bindings and Wasm explicitly
// so Bun also runs these tests and Node needs no experimental Wasm imports.
export async function loadDoubletsWeb(caller) {
  const entry = pathToFileURL(createRequire(caller).resolve('doublets-web'));
  const bindings = await import(new URL('./doublets_web_bg.js', entry).href);
  const bytes = await readFile(new URL('./doublets_web_bg.wasm', entry));
  const { instance } = await globalThis.WebAssembly.instantiate(bytes, {
    './doublets_web_bg.js': bindings,
  });
  bindings.__wbg_set_wasm(instance.exports);
  instance.exports.__wbindgen_start();
  return bindings;
}
