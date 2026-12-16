// Checks that tar@8 still supports the create/extract calls made by the
// tar@^7 consumers in examples/universal-app (@capacitor/cli, app-builder-lib,
// node-gyp), which an npm override moves to tar@8.
// Usage: node experiments/tar8-consumer-compat.cjs <path-to-tar-package>
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tar = require(path.resolve(process.argv[2]));

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tar8-'));
  const src = path.join(root, 'src', 'pkg');
  fs.mkdirSync(path.join(src, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(src, 'a.txt'), 'A');
  fs.writeFileSync(path.join(src, 'sub', 'b.txt'), 'B');
  const file = path.join(root, 'out.tgz');
  // app-builder-lib archive.js: tar.create(args, [dir])
  await tar.create({ gzip: true, file, cwd: path.join(root, 'src') }, ['pkg']);
  // capacitor template.js / spm.js: tar.extract({ file, cwd })
  const plain = path.join(root, 'plain');
  fs.mkdirSync(plain);
  await tar.extract({ file, cwd: plain });
  // electronGet.js / node-gyp install.js: strip + filter
  const stripped = path.join(root, 'stripped');
  fs.mkdirSync(stripped);
  await tar.extract({
    file,
    cwd: stripped,
    strip: 1,
    filter: (p) => !p.endsWith('b.txt'),
  });
  const ok =
    fs.readFileSync(path.join(plain, 'pkg', 'sub', 'b.txt'), 'utf8') === 'B' &&
    fs.readFileSync(path.join(stripped, 'a.txt'), 'utf8') === 'A' &&
    !fs.existsSync(path.join(stripped, 'sub', 'b.txt'));
  fs.rmSync(root, { recursive: true, force: true });
  console.log(ok ? 'tar compat OK' : 'tar compat FAILED');
  process.exit(ok ? 0 : 1);
})();
