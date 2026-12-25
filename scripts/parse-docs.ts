/** Turns the two files of docs.godotengine.org into the compact lists the server loads. */

/** [docname, title], e.g. ["classes/class_node3d", "Node3D"] */
export type Page = [string, string];

/** Class name -> kind -> member names separated by spaces */
export type Members = Record<string, Record<string, string>>;

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');

/** searchindex.js is `Search.setIndex({...})` with parallel arrays `docnames` and `titles`. */
export function parseSearchIndex(js: string): Page[] {
  const data = JSON.parse(js.slice(js.indexOf('(') + 1, js.lastIndexOf(')')));
  return (data.docnames as string[]).map((name, i) => [
    name,
    plain(data.titles[i] ?? ''),
  ]);
}

/** The anchor Sphinx makes of a label: `class_node_private_method__ready` -> `class-node-private-method-ready` */
export const anchorOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const MEMBER =
  /^(class|enum)_([^_]+)_(?:(method|private_method|property|signal|constant|annotation|theme_font_size|theme_[a-z]+)_)?(.+)$/;

/** `inventory` is the unpacked part of objects.inv, one `name domain:role priority uri display` per line. */
export function parseInventory(inventory: string, pages: Page[]): Members {
  // The inventory is all lowercase: the class names get their spelling from the page titles
  const classes = new Map(
    pages
      .filter(([name]) => name.startsWith('classes/class_'))
      .map(([name, title]) => [name.slice(14), title]),
  );
  const found: Record<string, Record<string, string[]>> = {};
  for (const line of inventory.split('\n')) {
    const [label, , , uri = ''] = line.split(' ');
    const m = MEMBER.exec(label);
    if (!m) continue;
    const [, prefix, slug, group, rawName] = m;
    const kind = prefix === 'enum' ? 'enum' : group;
    const className = classes.get(slug);
    if (!kind || !className) continue;
    // Skip what would give a wrong link
    const anchor = uri.endsWith('$') ? label : uri.split('#')[1];
    if (anchor !== label && anchor !== anchorOf(label)) continue;
    // Constants are written in capitals; some global properties are named like a class
    const name =
      kind === 'constant'
        ? rawName.toUpperCase()
        : (classes.get(rawName) ?? rawName);
    ((found[className] ??= {})[kind] ??= []).push(name);
  }
  return Object.fromEntries(
    Object.entries(found).map(([name, kinds]) => [
      name,
      Object.fromEntries(
        Object.entries(kinds).map(([kind, names]) => [kind, names.join(' ')]),
      ),
    ]),
  );
}
