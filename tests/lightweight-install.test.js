import { runNpm } from './helpers/npm.js';
import { after, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  realpathSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { basename, dirname, join, resolve } from 'node:path';
import { buildSync } from 'esbuild';

import { checkArchive } from '../experiments/published-consumer/prepare.mjs';

const components = createRequire(import.meta.url);
const jsdom = pathToFileURL(components.resolve('jsdom')).href;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Pack each production dependency once, even if used by multiple features.
const archives = mkdtempSync(join(tmpdir(), 'ui-archives-'));
const tarballs = new Map();
function recordArchive(id, filename) {
  const digest = createHash('sha512')
    .update(readFileSync(join(archives, filename)))
    .digest('base64');
  tarballs.set(id, {
    resolved: `file:../${filename}`,
    integrity: `sha512-${digest}`,
  });
}

const remove = (path) =>
  rmSync(path, { recursive: true, force: true, maxRetries: 3 });
after(() => remove(archives));

function collectModules(roots) {
  const modules = new Map();
  function collect(name, parent, parentLocation) {
    // Bun treats ws as built in. Look up a package file to get npm search paths.
    const search = createRequire(
      join(parent ?? resolve('.'), 'package.json')
    ).resolve.paths(`${name}/package.json`);
    const path =
      name === '@link-foundation/ui'
        ? resolve('.')
        : realpathSync(
            search
              .map((dir) => join(dir, name))
              .find((dir) => existsSync(join(dir, 'package.json')))
          );
    const { version, dependencies, bin } = read(join(path, 'package.json'));
    // Hoist shared versions, but keep conflicting majors under their parent.
    let location = `node_modules/${name}`;
    if (modules.has(location) && modules.get(location).version !== version) {
      location = `${parentLocation}/${location}`;
    }
    if (modules.has(location)) {
      return;
    }
    modules.set(location, { path, name, version, dependencies, bin });
    for (const dependency of Object.keys(dependencies ?? {})) {
      collect(dependency, path, location);
    }
  }
  for (const name of roots) {
    collect(name);
  }
  return modules;
}

function consumer(verify) {
  let start = performance.now();
  function trace(phase) {
    const now = performance.now();
    if (process.env.UI_INSTALL_TRACE === '1') {
      console.error(
        '@link-foundation/ui',
        phase,
        Math.round(now - start),
        'ms'
      );
    }
    start = now;
  }
  const cwd = mkdtempSync(join(archives, 'consumer-'));
  const npm = (...args) =>
    runNpm([...args, '--offline', '--ignore-scripts'], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
  try {
    const roots = ['@link-foundation/ui'];
    const modules = collectModules(roots);
    trace('collect');

    for (const { path, name, version } of modules.values()) {
      const id = `${name}@${version}`;
      if (tarballs.has(id)) {
        continue;
      }
      if (roots.includes(name)) {
        continue;
      }
      // Some npm versions run prepare even with --ignore-scripts. Third-party
      // packages are already built and do not ship their build tools.
      const filename = `${id.replace('/', '-')}.tgz`;
      execFileSync(
        'tar',
        [
          '-czf',
          filename,
          '--exclude=node_modules',
          '-C',
          dirname(path),
          basename(path),
        ],
        { cwd: archives }
      );
      recordArchive(id, filename);
    }
    trace('third-party archives');
    const output = runNpm(
      ['pack', '--json', '--offline', '--pack-destination', archives],
      {
        encoding: 'utf8',
        env: { ...process.env, HUSKY: '0' },
        maxBuffer: 8 * 1024 * 1024,
      }
    );
    const [archive] = JSON.parse(output.slice(output.indexOf('[\n')));
    const paths = archive.files.map((file) => file.path);
    checkArchive(read('package.json'), paths);
    for (const path of paths) {
      assert.doesNotMatch(
        path,
        /^(?:tests|scripts|examples|packages\/site)\/|\/(?:tests|node_modules)\//u
      );
    }
    recordArchive(`${archive.name}@${archive.version}`, archive.filename);
    trace('framework archive');
    // npm otherwise unpacks every file: archive into its cache just to read
    // package.json, then extracts it again for the actual install.
    const manifest = { private: true, dependencies: {} };
    const packages = { '': manifest };
    for (const [location, { name, version, dependencies, bin }] of modules) {
      const archive = tarballs.get(`${name}@${version}`);
      if (roots.includes(name)) {
        manifest.dependencies[name] = archive.resolved;
      }
      packages[location] = { version, dependencies, bin, ...archive };
    }
    writeFileSync(join(cwd, 'package.json'), JSON.stringify(manifest));
    writeFileSync(
      join(cwd, 'package-lock.json'),
      JSON.stringify({ lockfileVersion: 3, packages })
    );
    trace('lockfile');
    npm('ci', '--omit=dev', '--no-audit', '--no-fund');
    trace('install');
    const tree = npm('ls', '--omit=dev', '--all', '--json');
    assert.doesNotMatch(
      tree,
      /"(@link-foundation\/ui-|lino-i18n"|simple-icons"|mermaid"|monaco-editor"|react"|vue")/u
    );
    trace('ls');
    const run = (source) =>
      execFileSync(
        'node',
        [
          '--input-type=module',
          '-e',
          `import assert from 'node:assert/strict';\n${source}`,
        ],
        { cwd }
      );
    // Every dependency must be a physical install from a local archive.
    const installed = read(
      join(cwd, 'node_modules/.package-lock.json')
    ).packages;
    for (const location of modules.keys()) {
      assert.equal(
        installed[location].resolved,
        packages[location].resolved,
        location
      );
      assert.equal(
        installed[location].integrity,
        packages[location].integrity,
        location
      );
    }
    verify(run, cwd);
    trace('exports');
  } finally {
    remove(cwd);
    trace('cleanup');
  }
}

// A site can import providers for their side effects while unused static
// marks should disappear. Exercise both in the same production bundle.
function checkSiteBundle(cwd, run) {
  const { metafile } = buildSync({
    absWorkingDir: cwd,
    stdin: {
      resolveDir: cwd,
      contents: `
        export { getEmbedProvider } from '@link-foundation/ui/controls/embed';
        import '@link-foundation/ui/controls/embed/providers/telegram';
        import github from '@link-foundation/ui/controls/icons/brand/github';
        import discord from '@link-foundation/ui/controls/icons/brand/discord';
        export { github };
      `,
    },
    bundle: true,
    format: 'esm',
    minify: true,
    metafile: true,
    outfile: 'site.mjs',
  });
  const [{ inputs }] = Object.values(metafile.outputs);
  for (const path of Object.keys(inputs)) {
    assert.doesNotMatch(
      path,
      /node_modules\/(?:@codemirror|@lezer|d3-scale|d3-shape|@vue|estree-walker)\//u
    );
  }
  const marks = Object.keys(inputs).filter(
    (path) => path.includes('/icons/brand') && inputs[path].bytesInOutput > 0
  );
  assert.equal(marks.length, 1);
  assert.ok(marks[0].endsWith('/brand/github.js'));
  run(`
    import { getEmbedProvider, github } from './site.mjs';
    assert.equal(typeof getEmbedProvider('telegram').render, 'function');
    assert.equal(getEmbedProvider('vk'), undefined);
    assert.equal(getEmbedProvider('x'), undefined);
    assert.deepEqual(Object.keys(github.icons), ['github']);
  `);
}

it('installs one archive offline and runs the public entries without optional peers', () => {
  consumer((run, cwd) => {
    checkEditor(run);
    checkChart(run);
    run(`
      import { fileURLToPath } from 'node:url';
      import { loadCatalogDir, UI_LOCALES_URL } from '@link-foundation/ui/i18n';
      const catalogs = await loadCatalogDir(fileURLToPath(UI_LOCALES_URL));
      for (const entry of ['@link-foundation/ui/i18n', '@link-foundation/ui/i18n/browser']) {
        const { createLocalizer, message } = await import(entry);
        const localizer = createLocalizer({ catalogs, locale: 'en' });
        assert.equal(localizer.text(message('ui.dialog.close')), 'Close');
      }
    `);
    run(`
      import { importVue, importDom } from '@link-foundation/ui/convert';
      import * as browser from '@link-foundation/ui/convert/browser';
      assert.equal(browser.importDom,importDom);
      assert.match(importVue('<template><button>Apply</button></template>').text,/Apply/);
    `);
    checkSiteBundle(cwd, run);
    run(`
      import {parseChart,chartTable} from '@link-foundation/ui/controls/charts';
      import {validateLino} from '@link-foundation/ui/controls/editor';
      assert.equal(validateLino('ok: button').ok,true);
      assert.equal(chartTable(parseChart(${JSON.stringify(chart)})).rows.length,4);
      import {mountControls} from '@link-foundation/ui/controls/controls';
      import {canonical} from '@link-foundation/ui/controls/links-view/configurations';
      assert.equal(typeof canonical,'function');
      import {mountControls as rootMount} from '@link-foundation/ui/controls';
      assert.equal(rootMount,mountControls);
      import {createSettingsPanel} from '@link-foundation/ui/controls/settings';
      import {buildNetwork,force} from '@link-foundation/ui/controls/links-view';
      import {mountForeignDevMode} from '@link-foundation/ui/devmode/foreign';
      import {importDom} from '@link-foundation/ui/import-dom';
      assert.equal(typeof mountControls,'function');
      assert.equal(typeof createSettingsPanel,'function');
      import { JSDOM } from '${jsdom}';
      const {window}=new JSDOM('<main></main>',{url:'https://example.test/',pretendToBeVisual:true});
      const main=window.document.querySelector('main');
      import {attachScrollNavigation} from '@link-foundation/ui/controls/layout';
      import {positionFloating} from '@link-foundation/ui/controls/overlays';
      import {createEmbed,getEmbedProvider} from '@link-foundation/ui/controls/embed';
      assert.equal(typeof positionFloating,'function');
      assert.equal(typeof createEmbed,'function');
      for(const name of ['telegram','vk','x']) {
        assert.equal(getEmbedProvider(name),undefined);
        const adapter=await import('@link-foundation/ui/controls/embed/providers/'+name);
        assert.equal(getEmbedProvider(name).render,adapter[name+'Provider'].render);
      }
      for(const name of ['discord','github','habr','stackoverflow','telegram','vk','x','youtube']) {
        const {default:mark}=await import('@link-foundation/ui/controls/icons/brand/'+name);
        assert.deepEqual(Object.keys(mark.icons),[name]);
        assert.match(mark.icons[name].body,/currentColor/);
        assert.equal(mark.records[0].id,'brand-'+name);
      }
      const nav=window.document.createElement('nav');
      nav.innerHTML='<a href="/home">Home</a>';
      const navigation=attachScrollNavigation(nav,{active:'/home'});
      assert.equal(nav.firstChild.getAttribute('aria-current'),'page');
      navigation.setActive(null);
      assert.equal(nav.firstChild.hasAttribute('aria-current'),false);
      navigation.disconnect();
      const mounted=mountControls(main,'ok: button\\n  label Apply');
      assert.equal(main.querySelector('button').textContent,'Apply');
      const inspector=await mountForeignDevMode({window});
      assert.ok(inspector.isOpen);
      await inspector.destroy();
      mounted.destroy();
      window.close();
      assert.equal(force(buildNetwork([{id:1,source:2,target:3}])).size,3);
      import {accessSync} from 'node:fs';
      const links=import.meta.resolve('@link-foundation/ui/controls/links-view');
      for(const type of ['layout','collision']) accessSync(new URL('../../dist/network-'+type+'.worker.mjs',links));
      const node={nodeType:1,localName:'button',attributes:[],childNodes:[]};
      assert.ok([...importDom(node).nodeMap.values()].includes(node));
      for(const style of ['controls','settings']) accessSync(new URL(import.meta.resolve('@link-foundation/ui/controls/'+style+'.css')));
    `);
  });
});

const chart = readFileSync(
  'packages/ui-components/tests/charts/fixtures/products-bar.lino',
  'utf8'
);

function checkEditor(run) {
  run(`
    import { JSDOM } from '${jsdom}';
    import { createEditorEngine } from '@link-foundation/ui/editor';
    const {window}=new JSDOM('',{pretendToBeVisual:true});
    Object.assign(globalThis,{window,document:window.document,MutationObserver:window.MutationObserver});
    const editor=await createEditorEngine('codemirror',document.body);
    await editor.setDocument({id:'doc',language:'json',text:'{}'});
    assert.equal(editor.view.state.doc.toString(),'{}');
    editor.destroy();
    window.close();
  `);
}

function checkChart(run) {
  run(`
    import {parseChart, renderChartSvg} from '@link-foundation/ui/charts';
    assert.match(renderChartSvg(parseChart(${JSON.stringify(chart)})), /<svg/);
  `);
}
