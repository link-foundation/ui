import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';

// Avoid cmd.exe argument interpolation and orphaned npm children. Resolve
// Node explicitly since the calling runtime can also be Bun or Deno.
export function runNpm(args, options) {
  if (process.platform !== 'win32') {
    return execFileSync('npm', args, options);
  }
  const node = execFileSync('node', ['-p', 'process.execPath'], {
    encoding: 'utf8',
  }).trim();
  const cli = join(dirname(node), 'node_modules/npm/bin/npm-cli.js');
  return execFileSync(node, [cli, ...args], options);
}
