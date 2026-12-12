import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareVersions, compile, ENGINE_VERSION, parseVersion } from '@emaki/format';

const header = (v: string) => compile(`---\nemaki: ${v}\n---\nlabel start:\n  "Hi."\n`).diagnostics;

describe('the Emaki a game is made with', () => {
  it('reads and compares versions', () => {
    expect(parseVersion('0.1.0')).toEqual([0, 1, 0]);
    expect(parseVersion(' 1.2 ')).toEqual([1, 2, 0]);
    expect(parseVersion('v2.10.3')).toEqual([2, 10, 3]);
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('1.2.3-beta')).toBeNull();
    expect(compareVersions([0, 10, 0], [0, 9, 9])).toBeGreaterThan(0);
    expect(compareVersions([1, 0, 0], [1, 0, 0])).toBe(0);
    expect(compareVersions([0, 1, 2], [0, 2, 0])).toBeLessThan(0);
  });

  it('warns when a game needs a newer Emaki, and when the version is unreadable', () => {
    expect(header(ENGINE_VERSION)).toEqual([]);
    expect(header('0.0.1')).toEqual([]);
    const [major, minor] = parseVersion(ENGINE_VERSION)!;
    const newer = header(`${major}.${minor + 1}.0`);
    expect(newer.map((d) => [d.code, d.severity])).toEqual([['newer-emaki', 'warning']]);
    expect(newer[0]!.message).toContain(`newer than this one (${ENGINE_VERSION})`);
    expect(header('soon').map((d) => d.code)).toEqual(['bad-emaki-version']);
    // A game that doesn't say is fine: it was made before games recorded it.
    expect(compile('label start:\n  "Hi."\n').diagnostics).toEqual([]);
  });

  it('is the engine packages\' version', () => {
    const root = new URL('../../', import.meta.url);
    for (const dir of readdirSync(root)) {
      if (dir === 'studio' || dir === 'vscode') continue; // released on their own
      const pkg = JSON.parse(readFileSync(new URL(`${dir}/package.json`, root), 'utf8')) as { version: string };
      expect(`${dir} ${pkg.version}`).toBe(`${dir} ${ENGINE_VERSION}`);
    }
  });
});
