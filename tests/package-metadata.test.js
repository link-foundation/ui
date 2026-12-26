import { describe, it, expect } from 'test-anywhere';
import { readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
const lockJson = JSON.parse(readFileSync('package-lock.json', 'utf8'));
describe('framework metadata', () => {
  it('has one public manifest and no workspace links', () => {
    expect(packageJson.name).toBe('@link-foundation/ui');
    expect(packageJson.private).toBeUndefined();
    expect(packageJson.workspaces).toBeUndefined();
    expect(packageJson.publishConfig).toEqual({ access: 'public' });
    expect(packageJson.license).toBe('Unlicense');
    expect(lockJson.name).toBe(packageJson.name);
    expect(lockJson.packages[''].name).toBe(packageJson.name);
    expect(lockJson.packages[''].workspaces).toBeUndefined();
    expect(lockJson.packages[''].bin).toEqual(packageJson.bin);
    expect(Object.values(lockJson.packages).some((entry) => entry.link)).toBe(
      false
    );
  });

  it('points repository, homepage and bugs at link-foundation/ui', () => {
    expect(packageJson.repository).toEqual({
      type: 'git',
      url: 'git+https://github.com/link-foundation/ui.git',
    });
    expect(packageJson.homepage).toBe(
      'https://github.com/link-foundation/ui#readme'
    );
    expect(packageJson.bugs).toEqual({
      url: 'https://github.com/link-foundation/ui/issues',
    });
  });

  it('keeps all feature entries public and integration peers optional', () => {
    const entries = Object.keys(packageJson.exports).filter(
      (key) => key !== '.' && key.split('/').length === 2
    );
    expect(entries).toEqual([
      './animation',
      './charts',
      './components',
      './config',
      './controls',
      './convert',
      './core',
      './designer',
      './devmode',
      './dom',
      './editor',
      './i18n',
      './import-dom',
      './links',
      './react',
      './react-native',
      './settings',
      './sound',
      './store',
      './style',
      './themes',
      './tokens',
      './vue',
    ]);
    for (const name of Object.keys(packageJson.peerDependencies)) {
      expect(packageJson.peerDependenciesMeta[name].optional).toBe(true);
    }
  });
});
