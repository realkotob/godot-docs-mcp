/**
 * update-versions.ts
 *
 * Asks Read the Docs, which hosts docs.godotengine.org, for the published versions and adds new ones
 * (4.3 and up) to src/versions.ts. Versions are only ever added, never removed.
 *
 * Usage: npm run update-versions [-- <file with a saved answer>]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_VERSIONS } from '../src/versions';

const TARGET = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'versions.ts');
const LIST = 'https://readthedocs.org/api/v3/projects/godot/versions/?active=true&limit=100';
const OLDEST = [4, 3];

type Listed = { slug: string; built: boolean };

const parts = (v: string) => v.split('.').map(Number);
const newestFirst = (a: string, b: string) => parts(b)[0] - parts(a)[0] || parts(b)[1] - parts(a)[1];
const isWanted = (v: string) =>
  /^\d+\.\d+$/.test(v) && (parts(v)[0] > OLDEST[0] || (parts(v)[0] === OLDEST[0] && parts(v)[1] >= OLDEST[1]));

async function published(): Promise<string[]> {
  const saved = process.argv[2];
  let body: { results?: Listed[] };
  if (saved) {
    body = JSON.parse(readFileSync(saved, 'utf8'));
  } else {
    const res = await fetch(LIST, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`${LIST}: ${res.status} ${res.statusText}`);
    body = (await res.json()) as { results?: Listed[] };
  }
  const slugs = (body.results ?? []).filter((v) => v.built).map((v) => v.slug);
  if (!slugs.includes('stable')) throw new Error('The version list looks wrong: it has no "stable". Nothing changed.');
  return slugs.filter(isWanted);
}

async function main() {
  const current: string[] = SUPPORTED_VERSIONS.filter(isWanted);
  const added = (await published()).filter((v) => !current.includes(v)).sort(newestFirst);

  if (added.length === 0) {
    console.log(`No new versions. Supported: ${SUPPORTED_VERSIONS.join(', ')}`);
  } else {
    const all = ['stable', 'latest', ...[...current, ...added].sort(newestFirst)];
    writeFileSync(
      TARGET,
      `// Written by scripts/update-versions.ts (npm run update-versions), which adds new Godot versions.
export const SUPPORTED_VERSIONS = [
${all.map((v) => `  '${v}',`).join('\n')}
] as const;
export type Version = (typeof SUPPORTED_VERSIONS)[number];

/** One explicit loader for each search index, to help the bundler */
export const indexLoaders = {
${all.map((v) => `  '${v}': () => import('./indexes/${v}/searchindex.js.json'),`).join('\n')}
};
`,
    );
    console.log(`Added: ${added.join(', ')}`);
  }
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});
