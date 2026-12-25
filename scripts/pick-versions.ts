/** The rule for which Godot versions the server offers: stable, latest and the newest three numbered ones. */

export const NUMBERED = 3;

export type Listed = { slug: string; built: boolean };

const isNumbered = (v: string) => /^\d+\.\d+$/.test(v);
const parts = (v: string) => v.split('.').map(Number);
const newestFirst = (a: string, b: string) =>
  parts(b)[0] - parts(a)[0] || parts(b)[1] - parts(a)[1];

/** `current` are the supported names, `listed` is what Read the Docs publishes. Throws if that list looks broken. */
export function pickVersions(
  current: readonly string[],
  listed: Listed[] | undefined,
): string[] {
  const published = (listed ?? []).filter((v) => v.built).map((v) => v.slug);
  if (!published.includes('stable')) {
    throw new Error(
      'The version list looks wrong: it has no "stable". Nothing changed.',
    );
  }
  const numbered = [
    ...new Set([...current, ...published].filter(isNumbered)),
  ].sort(newestFirst);
  return ['stable', 'latest', ...numbered.slice(0, NUMBERED)];
}

/** The text of src/versions.ts */
export function versionsFile(versions: string[]): string {
  const loaders = (file: string) =>
    versions
      .map((v) => `  '${v}': () => import('./indexes/${v}/${file}'),`)
      .join('\n');
  return `// Written by scripts/update-versions.ts (npm run update-versions): stable, latest and the newest three versions.
export const SUPPORTED_VERSIONS = [
${versions.map((v) => `  '${v}',`).join('\n')}
] as const;
export type Version = (typeof SUPPORTED_VERSIONS)[number];

/** One explicit loader for each list, to help the bundler */
export const pageLoaders = {
${loaders('pages.json')}
};

export const memberLoaders = {
${loaders('members.json')}
};
`;
}
