/** Finds pages (by name and title) and class members (by their exact name). */

import MiniSearch from 'minisearch';
import { memberLoaders, pageLoaders, type Version } from './versions';
import { anchorOf } from '../scripts/parse-docs';

export type Hit = {
  /** e.g. `classes/class_node3d` */
  docname: string;
  /** The line shown: a page title, or `Class.member (kind)` */
  label: string;
  url: string;
  /** The term names exactly this */
  exact: boolean;
  member?: { className: string; name: string; anchor: string };
};

export const docsUrl = (version: Version, docname: string) =>
  `https://docs.godotengine.org/en/${version}/${docname}.html`;

type PageDoc = { id: number; name: string; title: string; category: string };
type MemberEntry = { className: string; kind: string; name: string };

export type Index = {
  pages: PageDoc[];
  byDocname: Map<string, PageDoc>;
  /** Lowercase name, title or file name -> pages */
  byName: Map<string, PageDoc[]>;
  classes: Map<string, string>;
  text: MiniSearch<PageDoc>;
};

const STOPWORDS = new Set(
  'a an and are be can do for from how i in is it my of on or the to use using what with'.split(
    ' ',
  ),
);

/** Words and numbers; version numbers such as 4.8 stay whole */
const tokenize = (text: string): string[] =>
  text.toLowerCase().match(/\d+(?:\.\d+)+|[a-z0-9@]+/g) ?? [];

/** Numbers must be exact; names such as Node3D may be started or misspelt */
const isNumber = (word: string) => /^[\d.]+$/.test(word);

const normalize = (text: string) =>
  text.toLowerCase().replace(/\s+/g, ' ').trim();

const indexes = new Map<Version, Promise<Index>>();
const memberMaps = new Map<Version, Promise<Map<string, MemberEntry[]>>>();

async function buildIndex(version: Version): Promise<Index> {
  const raw = (await pageLoaders[version]()).default as unknown as [
    string,
    string,
  ][];
  const pages = raw.map(([name, title], id) => ({
    id,
    name,
    title,
    category: name.split('/')[0],
  }));
  const byName = new Map<string, PageDoc[]>();
  const classes = new Map<string, string>();
  for (const page of pages) {
    const file = page.name.slice(page.name.lastIndexOf('/') + 1);
    if (page.name.startsWith('classes/class_'))
      classes.set(normalize(page.title), page.title);
    for (const key of new Set([
      normalize(page.title),
      page.name.toLowerCase(),
      file.toLowerCase(),
    ])) {
      if (!key || key === 'index') continue;
      byName.set(key, [...(byName.get(key) ?? []), page]);
    }
  }
  const text = new MiniSearch<PageDoc>({
    fields: ['title', 'name'],
    tokenize,
    searchOptions: {
      boost: { title: 3 },
      boostDocument: (id) =>
        pages[id as number].category === 'classes' ? 1.2 : 1,
      prefix: (term) => term.length > 2 && !isNumber(term),
      fuzzy: (term) => (isNumber(term) ? false : 0.2),
    },
  });
  text.addAll(pages);
  return {
    pages,
    byDocname: new Map(pages.map((p) => [p.name, p])),
    byName,
    classes,
    text,
  };
}

async function buildMembers(
  version: Version,
): Promise<Map<string, MemberEntry[]>> {
  const data = (await memberLoaders[version]()).default as unknown as Record<
    string,
    Record<string, string>
  >;
  const map = new Map<string, MemberEntry[]>();
  for (const [className, kinds] of Object.entries(data)) {
    for (const [kind, names] of Object.entries(kinds)) {
      for (const name of names.split(' ')) {
        const key = name.toLowerCase().replace(/^@/, '');
        const list = map.get(key);
        if (list) list.push({ className, kind, name });
        else map.set(key, [{ className, kind, name }]);
      }
    }
  }
  return map;
}

function once<T>(
  cache: Map<Version, Promise<T>>,
  version: Version,
  build: (v: Version) => Promise<T>,
): Promise<T> {
  let made = cache.get(version);
  if (!made) {
    const started = Date.now();
    made = build(version).then(
      (result) => {
        console.info(
          `Built ${build.name} for ${version} in ${Date.now() - started} ms`,
        );
        return result;
      },
      (err) => {
        cache.delete(version);
        console.error(`Failed to load the lists of version "${version}":`, err);
        throw new Error(
          `Documentation index for version "${version}" is not available`,
        );
      },
    );
    cache.set(version, made);
  }
  return made;
}

export const indexOf = (version: Version) => once(indexes, version, buildIndex);
const membersOf = (version: Version) => once(memberMaps, version, buildMembers);

function memberHit(
  version: Version,
  { className, kind, name }: MemberEntry,
): Hit {
  const docname = `classes/class_${className.toLowerCase()}`;
  const anchor = anchorOf(
    `${kind === 'enum' ? 'enum' : 'class'}_${className}_${kind === 'enum' ? '' : `${kind}_`}${name}`,
  );
  const shown =
    kind === 'private_method' ? 'method' : kind.replaceAll('_', ' ');
  return {
    docname,
    label: `${className}.${name} (${shown})`,
    url: `${docsUrl(version, docname)}#${anchor}`,
    exact: true,
    member: { className, name, anchor },
  };
}

/** `Node3D.position` -> ['Node3D', 'position']; `Node3D position` too, if Node3D is a class */
export function splitMember(
  term: string,
  index: Index,
): [string | undefined, string] | null {
  const m = /^(?:(@?[\w]+)(\.|::|\s+))?(@?[\w/]+)$/.exec(
    term.trim().replace(/\(.*\)$/, ''),
  );
  if (!m) return null;
  const [, owner, separator, name] = m;
  if (!owner) return [undefined, name];
  const className = index.classes.get(owner.toLowerCase());
  if (!className && /\s/.test(separator)) return null;
  return [className ?? owner, name];
}

/**
 * The members of that name, of one class or of all.
 * The setter or getter of a property is described with the property.
 */
export async function findMembers(
  version: Version,
  name: string,
  className?: string,
): Promise<Hit[]> {
  const map = await membersOf(version);
  const of = (key: string) =>
    (map.get(key) ?? []).filter(
      (e) =>
        !className || e.className.toLowerCase() === className.toLowerCase(),
    );
  const key = name.toLowerCase().replace(/^@/, '');
  let entries = of(key);
  if (entries.length === 0 && /^(set|get|is)_/.test(key)) {
    entries = of(key.replace(/^(set|get|is)_/, '')).filter(
      (e) => e.kind === 'property',
    );
  }
  return entries.map((e) => memberHit(version, e));
}

function searchPages(index: Index, term: string): PageDoc[] {
  const words = tokenize(term);
  const useful = words.filter((word) => !STOPWORDS.has(word));
  const query = (useful.length ? useful : words).join(' ');
  if (!query) return [];
  let found = index.text.search(query, { combineWith: 'AND' });
  if (found.length === 0) found = index.text.search(query);
  // A title made up of the asked words beats a longer one that only contains them
  const asked = tokenize(query);
  const covered = (title: string) => {
    const words = tokenize(title).filter((word) => !STOPWORDS.has(word));
    return (
      words.filter((word) => asked.some((a) => word.startsWith(a))).length /
      (words.length || 1)
    );
  };
  return found
    .map((result) => ({
      page: index.pages[result.id],
      score: result.score * (1 + covered(index.pages[result.id].title)),
    }))
    .sort((a, b) => b.score - a.score)
    .map((result) => result.page);
}

/** Every match, best first: exact page, exact member, then pages by relevance. */
export async function findHits(term: string, version: Version): Promise<Hit[]> {
  const index = await indexOf(version);
  const pageHit = (page: PageDoc, exact: boolean): Hit => ({
    docname: page.name,
    label: page.title || page.name,
    url: docsUrl(version, page.name),
    exact,
  });

  const plain = normalize(term).replace(/\(\)$/, '');
  // "area 3d" names the class Area3D
  const joined = plain.replaceAll(' ', '');
  const spaced =
    joined !== plain && index.classes.has(joined)
      ? (index.byName.get(joined) ?? [])
      : [];
  const parts = splitMember(term, index);
  const members = parts ? await findMembers(version, parts[1], parts[0]) : [];
  // A class without that member of its own (it may inherit it): show the class
  const owner =
    parts?.[0] && !members.length
      ? (index.byName.get(parts[0].toLowerCase()) ?? [])
      : [];
  const named = [
    ...new Set([...(index.byName.get(plain) ?? []), ...spaced, ...owner]),
  ].sort(
    (a, b) =>
      Number(b.category === 'classes') - Number(a.category === 'classes'),
  );
  // Something that can only be code: no need for pages that merely share a word with it
  const isCode = /[_@.(]|::/.test(term) && !/\s/.test(term.trim());
  const pages =
    members.length && (isCode || parts?.[0]) ? [] : searchPages(index, term);
  const others = pages
    .filter((page) => !named.includes(page))
    .map((page) => pageHit(page, false));

  return [
    ...named.map((page) => pageHit(page, true)),
    // A plain word such as "position" is a member of many classes: leave room for pages
    ...members.slice(0, 5),
    ...others.slice(0, 5),
    ...members.slice(5),
    ...others.slice(5),
  ];
}
