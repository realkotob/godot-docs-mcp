// Written by scripts/update-versions.ts (npm run update-versions), which adds new Godot versions.
export const SUPPORTED_VERSIONS = [
  'stable',
  'latest',
  '4.8',
  '4.7',
  '4.6',
  '4.5',
  '4.4',
  '4.3',
] as const;
export type Version = (typeof SUPPORTED_VERSIONS)[number];

/** One explicit loader for each search index, to help the bundler */
export const indexLoaders = {
  'stable': () => import('./indexes/stable/searchindex.js.json'),
  'latest': () => import('./indexes/latest/searchindex.js.json'),
  '4.8': () => import('./indexes/4.8/searchindex.js.json'),
  '4.7': () => import('./indexes/4.7/searchindex.js.json'),
  '4.6': () => import('./indexes/4.6/searchindex.js.json'),
  '4.5': () => import('./indexes/4.5/searchindex.js.json'),
  '4.4': () => import('./indexes/4.4/searchindex.js.json'),
  '4.3': () => import('./indexes/4.3/searchindex.js.json'),
};
