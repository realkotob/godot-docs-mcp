/**
 * setup-key.ts: gives this computer access to the server. Run it yourself, in your own terminal.
 *
 * Makes a random key, stores it as the Worker secret MCP_API_KEY, then writes it into the user
 * settings of Claude Code (all projects) as a header of the "godot-docs" server, and into those of
 * Codex and Gemini if they have a "godot-docs" server. Without the key the server answers nothing.
 * Running it again replaces the key. The key is never printed or passed as an argument.
 *
 *   npm run setup-key                        server, then this computer
 *   npm run setup-key -- <url>               the same, with another server address
 *   npm run setup-key -- --local-only        second computer: asks for the key, leaves the server alone
 *   npm run setup-key -- --switch-account sign in to another Cloudflare account first
 *   npm run setup-key -- --dry-run           only says what would happen
 *
 * A second computer needs the same key: copy it from ~/.claude.json of the first one, because
 * a new key made on the second computer would replace the first one.
 */

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'godot-docs';
const SECRET = 'MCP_API_KEY';

const CONFIG = join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json');
const BACKUP = `${CONFIG}.before-setup-key`;

type Config = {
  mcpServers?: Record<string, Record<string, unknown> & { url?: string }>;
};

const readConfig = (): Config =>
  existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')) : {};

/** Changes only the one entry. Writes a new file beside the old one, then swaps them. */
function writeConfig(url: string, key: string) {
  // Read again: Claude Code writes this file often
  const config = readConfig();
  config.mcpServers ??= {};
  config.mcpServers[NAME] = {
    type: 'http',
    url,
    headers: { Authorization: `Bearer ${key}` },
  };
  const target = existsSync(CONFIG) ? realpathSync(CONFIG) : CONFIG;
  const temporary = `${target}.new-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, {
    mode: 0o600,
  });
  renameSync(temporary, target);
}

const CODEX = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml');
const GEMINI = join(homedir(), '.gemini', 'settings.json');

/** Writes a new file beside the old one, readable only by you, then swaps them. Keeps a backup. */
function replaceFile(file: string, text: string) {
  const target = realpathSync(file);
  copyFileSync(target, `${target}.before-setup-key`);
  chmodSync(`${target}.before-setup-key`, 0o600);
  const temporary = `${target}.new-${process.pid}`;
  writeFileSync(temporary, text, { mode: 0o600 });
  renameSync(temporary, target);
}

/** Codex and Gemini, if they are installed and already know the server. Other entries stay as they are. */
function writeOthers(url: string, key: string) {
  const authorization = `Bearer ${key}`;
  if (existsSync(CODEX)) {
    const lines = readFileSync(CODEX, 'utf8').split('\n');
    const start = lines.findIndex((line) => line.trim() === `[mcp_servers.${NAME}]`);
    if (start >= 0) {
      let end = lines.findIndex((line, i) => i > start && line.trim().startsWith('['));
      if (end < 0) end = lines.length;
      const rest = lines.slice(start + 1, end).filter((line) => !/^\s*(url|http_headers)\s*=/.test(line));
      const entry = [`url = "${url}"`, `http_headers = { Authorization = "${authorization}" }`];
      lines.splice(start + 1, end - start - 1, ...entry, ...rest);
      replaceFile(CODEX, lines.join('\n'));
      console.log(`Codex: key written to ${CODEX}`);
    }
  }
  if (existsSync(GEMINI)) {
    const config: Config = JSON.parse(readFileSync(GEMINI, 'utf8'));
    const entry = config.mcpServers?.[NAME];
    if (entry) {
      entry.url = url;
      entry.headers = { Authorization: authorization };
      replaceFile(GEMINI, `${JSON.stringify(config, null, 2)}\n`);
      console.log(`Gemini: key written to ${GEMINI}`);
    }
  }
}

function wrangler(
  args: string[],
  options: { input?: string; capture?: boolean } = {},
) {
  return spawnSync('npx', ['wrangler', ...args], {
    cwd: ROOT,
    input: options.input,
    encoding: 'utf8',
    stdio: options.capture
      ? 'pipe'
      : [
          options.input === undefined ? 'inherit' : 'pipe',
          'inherit',
          'inherit',
        ],
  });
}

/** Reads one line without showing it */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode?.(true);
  stdin.setEncoding('utf8');
  return new Promise((done, fail) => {
    let typed = '';
    const finish = () => {
      stdin.setRawMode?.(false);
      stdin.pause();
      stdout.write('\n');
      done(typed.trim());
    };
    stdin.on('data', (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u0003') {
          stdin.setRawMode?.(false);
          return fail(new Error('Stopped. Nothing changed.'));
        }
        if (char === '\u007f') typed = typed.slice(0, -1);
        else typed += char;
      }
    });
    stdin.on('end', finish);
  });
}

/** Asks the server itself whether it knows the key: the only proof that it went to the right Cloudflare account */
async function serverKnows(url: string, key: string, seconds: number) {
  const end = Date.now() + seconds * 1000;
  do {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (res?.ok) return true;
    await new Promise((done) => setTimeout(done, 2000));
  } while (Date.now() < end);
  return false;
}

const OTHER_ACCOUNT =
  'You are probably signed in to another Cloudflare account than the one the server runs in. ' +
  'Sign out at dash.cloudflare.com, then run: npm run setup-key -- --switch-account';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const localOnly = args.includes('--local-only');
  const unknown = args.filter(
    (a) => a.startsWith('-') &&
      !['--dry-run', '--local-only', '--switch-account'].includes(a),
  );
  if (unknown.length)
    throw new Error(`Unknown option: ${unknown.join(' ')}. Nothing changed.`);

  // Fails here, before anything changes, if the settings cannot be read
  const url =
    args.find((a) => !a.startsWith('-')) ??
    readConfig().mcpServers?.[NAME]?.url;
  if (!url)
    throw new Error(
      `No "${NAME}" server in ${CONFIG} yet. Give its address: npm run setup-key -- https://.../mcp`,
    );
  const address = new URL(url);
  if (address.protocol !== 'https:' && address.hostname !== 'localhost') {
    throw new Error(
      'The address must start with https://, or the key would travel unprotected.',
    );
  }

  if (dryRun) {
    console.log(`Dry run, nothing is changed. It would:`);
    if (!localOnly)
      console.log(
        `  1. make a new key and store it as the Worker secret ${SECRET} (npx wrangler secret put)`,
      );
    else console.log('  1. ask for the key of the server');
    console.log(
      `  2. set the server "${NAME}" (${url}) with that key in ${CONFIG}, backup in ${BACKUP}`,
    );
    return;
  }

  // Fails here too if the settings cannot be written
  if (existsSync(CONFIG)) {
    copyFileSync(CONFIG, BACKUP);
    chmodSync(BACKUP, 0o600);
  } else {
    writeFileSync(CONFIG, '{}\n', { mode: 0o600 });
  }

  let key: string;
  if (localOnly) {
    key = await askHidden(
      'Paste the API key (it stays hidden), then press Enter: ',
    );
    if (!/^[\w-]{32,}$/.test(key))
      throw new Error('That does not look like a key. Nothing changed.');
  } else {
    if (args.includes('--switch-account')) wrangler(['logout']);
    const who = wrangler(['whoami'], { capture: true });
    if (
      who.status !== 0 ||
      /not authenticated/i.test(`${who.stdout}${who.stderr}`)
    ) {
      if (wrangler(['login']).status !== 0)
        throw new Error('Could not log in to Cloudflare. Nothing changed.');
    }
    // `secret put` would create a new, empty Worker if there is none
    if (wrangler(['secret', 'list'], { capture: true }).status !== 0) {
      throw new Error(`There is no such server in this Cloudflare account. Nothing changed. ${OTHER_ACCOUNT}`);
    }
    key = randomBytes(32).toString('base64url');
    if (wrangler(['secret', 'put', SECRET], { input: key }).status !== 0) {
      throw new Error(
        'The server did not take the key, so this computer was not changed. Fix the message above and run it again.',
      );
    }
  }

  console.log('Asking the server whether it knows the key ...');
  if (!(await serverKnows(url, key, 40))) {
    throw new Error(
      `${url} does not know this key, so this computer was not changed. ${localOnly ? 'Check that you copied the whole key.' : OTHER_ACCOUNT}`,
    );
  }

  try {
    writeConfig(url, key);
  } catch (err) {
    const next = localOnly
      ? 'run it again'
      : 'run it again (that makes a new key for both)';
    throw new Error(
      `Could not write ${CONFIG}: ${err}. This computer is unchanged; ${next}.`,
    );
  }
  writeOthers(url, key);
  console.log(
    `Done. "${NAME}" in ${CONFIG} now sends the key. Restart Claude Code sessions to use it.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
