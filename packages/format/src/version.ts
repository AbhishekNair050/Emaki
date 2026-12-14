/**
 * Which Emaki a game is made with (D-075). `emaki new` and the importers write this version into a new game's header
 * (`emaki: 0.2.0`), builds record it in game.json, and the compiler warns when a game asks for a newer Emaki than
 * the one opening it. It's the engine packages' version: a test keeps them the same.
 */
export const ENGINE_VERSION = '0.2.0';

/** `0.1.0` or `0.1` as numbers, or null when it isn't a version. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Negative when a is older than b, 0 when they're the same, positive when a is newer. */
export function compareVersions(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
