/**
 * update-versions.ts
 *
 * Asks Read the Docs, which hosts docs.godotengine.org, for the published versions and rewrites
 * src/versions.ts: stable, latest and the newest three numbered versions (see pick-versions.ts).
 * In GitHub Actions the newly added versions are also written to the step output "added".
 *
 * Usage: npm run update-versions [-- <file with a saved answer>]
 */

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_VERSIONS } from '../src/versions';
import { type Listed, pickVersions, versionsFile } from './pick-versions';

const TARGET = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'versions.ts');
const LIST = 'https://readthedocs.org/api/v3/projects/godot/versions/?active=true&limit=100';

async function listed(): Promise<Listed[] | undefined> {
  const saved = process.argv[2];
  if (saved) return JSON.parse(readFileSync(saved, 'utf8')).results;
  const res = await fetch(LIST, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${LIST}: ${res.status} ${res.statusText}`);
  return ((await res.json()) as { results?: Listed[] }).results;
}

async function main() {
  const current: readonly string[] = SUPPORTED_VERSIONS;
  const next = pickVersions(current, await listed());
  const added = next.filter((v) => !current.includes(v));
  const dropped = current.filter((v) => !next.includes(v));
  writeFileSync(TARGET, versionsFile(next));
  console.log(`Supported: ${next.join(', ')}. Added: ${added.join(', ') || 'none'}. Dropped: ${dropped.join(', ') || 'none'}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `added=${added.join(', ')}\n`);
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});
