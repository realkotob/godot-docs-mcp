/**
 * generate-indexes.ts
 *
 * Downloads the search index and the object inventory of each supported version from
 * docs.godotengine.org and writes two compact lists to src/indexes/<version>/:
 * pages.json (every page with its title) and members.json (every class member).
 * A run over all versions also removes the folders of versions that are no longer supported.
 *
 * Usage:
 *   npm run generate-indexes              # generate all supported versions
 *   npm run generate-indexes -- stable    # generate only "stable"
 *   npm run generate-indexes -- 4.5 4.6   # generate specific versions
 *   npm run generate-indexes -- --help    # show this help message
 */

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { SUPPORTED_VERSIONS } from '../src/versions';
import { parseInventory, parseSearchIndex } from './parse-docs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INDEXES_DIR = resolve(__dirname, '..', 'src', 'indexes');

const supportsColor = process.stdout.isTTY ?? false;
const green = (s: string) => supportsColor ? `\x1b[32m${s}\x1b[0m` : s;
const red = (s: string) => supportsColor ? `\x1b[31m${s}\x1b[0m` : s;

// The docs site refuses requests that come too fast (429): wait longer each time
const WAITS_S = [5, 15, 30, 60];

async function download(url: string): Promise<Buffer> {
  console.log(`Downloading ${url}...`);
  for (const wait of [...WAITS_S, 0]) {
    let problem: string;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      await res.body?.cancel();
      problem = `${url}: ${res.status} ${res.statusText}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      problem = `${url}: ${err}`;
    }
    console.log(wait ? `${problem}. Trying again in ${wait} s` : problem);
    await new Promise((done) => setTimeout(done, wait * 1000));
  }
  throw new Error(`Could not download ${url}`);
}

async function generateIndex(version: string): Promise<boolean> {
  const base = `https://docs.godotengine.org/en/${version}`;
  try {
    const js = await download(`${base}/searchindex.js`);
    const inventory = await download(`${base}/objects.inv`);
    // objects.inv: four lines of text, then zlib data
    let start = 0;
    for (let i = 0; i < 4; i++) start = inventory.indexOf('\n', start) + 1;
    const pages = parseSearchIndex(js.toString('utf8'));
    const members = parseInventory(inflateSync(inventory.subarray(start)).toString('utf8'), pages);

    const dir = resolve(INDEXES_DIR, version);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, 'pages.json'), JSON.stringify(pages));
    writeFileSync(resolve(dir, 'members.json'), JSON.stringify(members));
    console.log(`[${version}] ${pages.length} pages, ${Object.keys(members).length} classes`);
    return true;
  } catch (err) {
    console.error(red(`[${version}] ${err instanceof Error ? err.message : err}`));
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    console.log(`Usage: generate-indexes [version ...]

Downloads Godot documentation search indexes and converts them to JSON
for use by the MCP server's search tools.

With no arguments, all supported versions are generated.
Pass one or more version names to generate only those.

Supported versions: ${SUPPORTED_VERSIONS.join(', ')}

Examples:
  npm run generate-indexes                # all versions
  npm run generate-indexes -- stable 4.6  # specific versions`);
    process.exit(0);
  }

  const versions = args.length > 0 ? args : [...SUPPORTED_VERSIONS];

  const invalid = versions.filter((v) => !(SUPPORTED_VERSIONS as readonly string[]).includes(v));
  if (invalid.length > 0) {
    console.error(red(`Unknown version(s): ${invalid.join(', ')}`));
    console.error(red(`Supported versions: ${SUPPORTED_VERSIONS.join(', ')}`));
    process.exit(1);
  }

  if (args.length === 0 && existsSync(INDEXES_DIR)) {
    for (const entry of readdirSync(INDEXES_DIR, { withFileTypes: true })) {
      if (entry.isDirectory() && !(SUPPORTED_VERSIONS as readonly string[]).includes(entry.name)) {
        rmSync(resolve(INDEXES_DIR, entry.name), { recursive: true, force: true });
        console.log(`Removed the lists of ${entry.name}`);
      }
    }
  }

  console.log(`Generating indexes for: ${versions.join(', ')}\n`);

  // One after the other, to stay below the limit of the docs site
  const results: boolean[] = [];
  for (const v of versions) results.push(await generateIndex(v));

  const succeeded: string[] = [];
  const failed: string[] = [];

  results.forEach((result, i) => {
    if (result) {
      succeeded.push(versions[i]);
    } else {
      failed.push(versions[i]);
    }
  });

  if (failed.length > 0) {
    console.log(red(`\nDone. ${succeeded.length}/${versions.length} indexes generated.`));
    if (succeeded.length > 0) {
      console.log(green(`  Succeeded: ${succeeded.join(', ')}`));
    }
    console.log(red(`  Failed: ${failed.join(', ')}`));
    process.exit(1);
  } else {
    console.log(green(`\nDone. ${succeeded.length}/${versions.length} indexes generated.`));
    console.log(green(`  Succeeded: ${succeeded.join(', ')}`));
  }
}

main();
