// Written by scripts/update-versions.ts (npm run update-versions): stable, latest and the newest three versions.
export const SUPPORTED_VERSIONS = [
  'stable',
  'latest',
  '4.8',
  '4.7',
  '4.6',
] as const;
export type Version = (typeof SUPPORTED_VERSIONS)[number];

/** One explicit loader for each list, to help the bundler */
export const pageLoaders = {
  'stable': () => import('./indexes/stable/pages.json'),
  'latest': () => import('./indexes/latest/pages.json'),
  '4.8': () => import('./indexes/4.8/pages.json'),
  '4.7': () => import('./indexes/4.7/pages.json'),
  '4.6': () => import('./indexes/4.6/pages.json'),
};

export const memberLoaders = {
  'stable': () => import('./indexes/stable/members.json'),
  'latest': () => import('./indexes/latest/members.json'),
  '4.8': () => import('./indexes/4.8/members.json'),
  '4.7': () => import('./indexes/4.7/members.json'),
  '4.6': () => import('./indexes/4.6/members.json'),
};
