/** The two tools */

import { AgeCache, fetchText } from './fetch';
import {
  articleOf,
  formatToc,
  getFullContent,
  inheritsOf,
  memberMarkdown,
  PAGE_SIZE,
  type ParsedPage,
  paginateContent,
  parsePage,
  resolveSection,
} from './page';
import { docsUrl, findHits, findMembers, type Hit, indexOf, splitMember } from './search';
import { SUPPORTED_VERSIONS, type Version } from './versions';

const MAX_RESULTS = 10;

type Result = { content: { type: 'text'; text: string }[]; isError?: boolean };

const reply = (text: string): Result => ({ content: [{ type: 'text', text }] });
const failure = (text: string): Result => ({ ...reply(text), isError: true });
const nothing = (term: string) => failure(`Failed to find any documentation for "${term}"`);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const searchDocs = async (searchTerm: string, version: Version = 'stable'): Promise<Result> => {
  try {
    const hits = await findHits(searchTerm, version);
    if (hits.length === 0) return nothing(searchTerm);
    const lines = hits.slice(0, MAX_RESULTS).map((hit) => `${hit.label} - ${hit.url}`);
    if (hits.length > MAX_RESULTS) lines.push(`${hits.length - MAX_RESULTS} more`);
    return reply(lines.join('\n'));
  } catch (err) {
    return failure(message(err));
  }
};

/** Articles of up to 8 million characters in all; a parsed page, added when first needed, roughly doubles that */
const pageCache = new AgeCache<{ article: string; parsed?: ParsedPage }>(8_000_000);

async function loadPage(url: string) {
  let page = pageCache.get(url);
  if (!page) {
    page = { article: articleOf(await fetchText(url)) };
    pageCache.set(url, page, page.article.length);
  }
  return page;
}

type Target = {
  url: string;
  version: Version;
  /** Set when one member was asked for */
  member?: { label: string; anchor: string };
  /** Said before the page, e.g. which of several was opened */
  note?: string;
};

const URL_OR_PATH = /^(?:https?:\/\/docs\.godotengine\.org\/en\/([^/]+)\/|\/?(?:en\/([^/]+)\/)?)([^\s?#:]+)\.html(?:\?[^#]*)?(?:#(\S*))?$/;

async function targetOfUrl(match: RegExpExecArray, fallback: Version): Promise<Target | Result> {
  const [, fromUrl, fromPath, path, anchor] = match;
  const named = fromUrl ?? fromPath;
  if (named && !(SUPPORTED_VERSIONS as readonly string[]).includes(named)) {
    return failure(`Version "${named}" is not supported. Supported: ${SUPPORTED_VERSIONS.join(', ')}.`);
  }
  const version = (named as Version | undefined) ?? fallback;
  let docname: string;
  try {
    docname = decodeURIComponent(path);
  } catch {
    return failure(`Not a valid docs address: ${match[0]}`);
  }
  if (!(await indexOf(version)).byDocname.has(docname)) {
    return failure(`There is no page "${docname}.html" in version "${version}".`);
  }
  const member = anchor && /^(class|enum)-/.test(anchor) ? { label: anchor, anchor } : undefined;
  return { url: docsUrl(version, docname), version, member };
}

const toTarget = (hit: Hit, version: Version, note?: string): Target => ({
  url: hit.url.split('#')[0],
  version,
  member: hit.member && { label: hit.label, anchor: hit.member.anchor },
  note,
});

/** `CharacterBody3D.position`: find the ancestor that has it */
async function targetOfInherited(className: string, name: string, version: Version): Promise<Target | Result | null> {
  if (!(await indexOf(version)).classes.has(className.toLowerCase())) return null;
  const page = await loadPage(docsUrl(version, `classes/class_${className.toLowerCase()}`));
  for (const ancestor of inheritsOf(page.article)) {
    const [hit] = await findMembers(version, name, ancestor);
    if (hit) return toTarget(hit, version, `${className} inherits ${name} from ${ancestor}.`);
  }
  const elsewhere = await findMembers(version, name);
  const where = elsewhere.length
    ? ` Classes that have one: ${elsewhere.slice(0, 5).map((h) => h.member?.className).join(', ')}.`
    : '';
  return failure(`${className} has no member "${name}", of its own or inherited.${where}`);
}

async function targetOfTerm(term: string, version: Version): Promise<Target | Result> {
  const address = URL_OR_PATH.exec(term.trim());
  if (address) return targetOfUrl(address, version);
  if (/^https?:/.test(term.trim())) return failure('Only addresses of pages on docs.godotengine.org can be opened.');

  const parts = splitMember(term, await indexOf(version));
  if (parts?.[0] && (await findMembers(version, parts[1], parts[0])).length === 0) {
    const inherited = await targetOfInherited(parts[0], parts[1], version);
    if (inherited) return inherited;
  }

  const hits = await findHits(term, version);
  const [first] = hits;
  if (!first) return nothing(term);
  // Ambiguous: several things have exactly this name, or nothing has it
  const rivals = hits.slice(1).filter((hit) => (first.exact ? hit.exact : true));
  const note = rivals.length
    ? `Opened ${first.label}. Also matching: ${rivals.slice(0, 3).map((hit) => hit.label).join(', ')}.`
    : undefined;
  return toTarget(first, version, note);
}

export const getDocsPageForTerm = async (
  searchTerm: string,
  version: Version = 'stable',
  section?: string,
  page?: number,
): Promise<Result> => {
  // Validate: page requires section
  if (page !== undefined && section === undefined) {
    return failure("The 'page' parameter requires a 'section' parameter.");
  }

  try {
    const target = await targetOfTerm(searchTerm, version);
    if ('content' in target) return target;
    const cached = await loadPage(target.url);
    const before = target.note ? `${target.note}\n` : '';

    // A section address wins over the member: it is how one reads on in the member's page
    if (target.member && section === undefined) {
      const markdown = memberMarkdown(cached.article, target.member.anchor);
      if (markdown) {
        return reply(`${before}URL: ${target.url}#${target.member.anchor}\n\n${markdown}`);
      }
    }

    cached.parsed ??= parsePage(cached.article, target.url);
    const result = readPage(cached.parsed, section, page);
    if (before && !result.isError) result.content[0].text = before + result.content[0].text;
    return result;
  } catch (err) {
    return failure(message(err));
  }
};

/** The table of contents, or the asked sections */
function readPage(parsedPage: ParsedPage, section: string | undefined, page: number | undefined): Result {
  // Mode 1: TOC (no section param)
  if (section === undefined) {
    // Include section 0 (Introduction) content inline, exclude it from the TOC listing
    const introNode = parsedPage.root.find(n => n.address === '0' && n.heading === '(Introduction)');
    const tocSections = parsedPage.root.filter(n => !(n.address === '0' && n.heading === '(Introduction)'));

    const tocLines = [
      `URL: ${parsedPage.url}`,
      `Total size: ${parsedPage.totalLines} lines, ${parsedPage.totalChars} chars`,
    ];

    if (introNode) {
      tocLines.push('', introNode.content);
    }

    if (parsedPage.description) {
      tocLines.push('', `Description:`, parsedPage.description);
    }

    tocLines.push(
      '',
      'Sections:',
      formatToc(tocSections),
      '',
      'To fetch a section, call this tool again with the same searchTerm and the section address (e.g., section="1" or section="5.1"). You can fetch multiple sections at once by separating addresses with spaces (e.g., section="1 3 5.1").',
    );

    return {
      content: [{ type: 'text' as const, text: tocLines.join('\n') }],
    };
  }

  // Split section into multiple addresses (space-separated)
  const sectionAddresses = section.trim().split(/\s+/);

  // Validate all section formats
  for (const addr of sectionAddresses) {
    if (!/^\d+(\.\d+)*$/.test(addr)) {
      return {
        content: [{
          type: 'text' as const,
          text: `Invalid section format '${addr}'. Use dot notation like '3', '5.1', '5.1.2'.`,
        }],
        isError: true,
      };
    }
  }

  // Pagination is not supported with multiple sections
  if (sectionAddresses.length > 1 && page !== undefined) {
    return {
      content: [{
        type: 'text' as const,
        text: `The 'page' parameter cannot be used when fetching multiple sections.`,
      }],
      isError: true,
    };
  }

  // Resolve all sections
  const resolvedSections: { node: ReturnType<typeof resolveSection>; address: string }[] = [];
  for (const addr of sectionAddresses) {
    const node = resolveSection(parsedPage.root, addr);

    if (!node) {
      // Build a helpful error message
      const parts = addr.split('.').map(Number);
      let parentNodes = parsedPage.root;
      let resolvedAddress = '';

      for (let i = 0; i < parts.length; i++) {
        if (parts[i] >= parentNodes.length || parts[i] < 0) {
          const rangeEnd = parentNodes.length - 1;
          const parentDesc = resolvedAddress
            ? `Section '${resolvedAddress}' has subsections ${resolvedAddress}.0-${resolvedAddress}.${rangeEnd}`
            : `This page has sections 0-${rangeEnd}`;
          return {
            content: [{
              type: 'text' as const,
              text: `Section '${addr}' does not exist. ${parentDesc}.`,
            }],
            isError: true,
          };
        }
        resolvedAddress = resolvedAddress ? `${resolvedAddress}.${parts[i]}` : `${parts[i]}`;
        parentNodes = parentNodes[parts[i]].children;
      }

      return {
        content: [{ type: 'text' as const, text: `Section '${addr}' does not exist.` }],
        isError: true,
      };
    }

    resolvedSections.push({ node, address: addr });
  }

  // Mode 2a: Multiple sections - concatenate all content
  if (resolvedSections.length > 1) {
    const parts: string[] = [`URL: ${parsedPage.url}`, ''];

    for (const { node } of resolvedSections) {
      const fullContent = getFullContent(node!);
      parts.push(`## Section ${node!.address}: ${node!.heading} (${node!.lineCount} lines, ${node!.charCount} chars)`, '', fullContent, '');
    }

    return {
      content: [{ type: 'text' as const, text: parts.join('\n') }],
    };
  }

  // Single section from here on
  const { node } = resolvedSections[0];

  // Get full content (including children)
  const fullContent = getFullContent(node!);

  // Mode 2: Section fits in one page
  if (fullContent.length <= PAGE_SIZE) {
    const header = `URL: ${parsedPage.url}\nSection ${node!.address}: ${node!.heading} (${node!.lineCount} lines, ${node!.charCount} chars)\n\n`;
    return {
      content: [{ type: 'text' as const, text: header + fullContent }],
    };
  }

  // Mode 3: Paginated section
  const requestedPage = page ?? 1;
  const { text: pageText, totalPages } = paginateContent(fullContent, requestedPage);

  if (requestedPage > totalPages || requestedPage < 1) {
    return {
      content: [{
        type: 'text' as const,
        text: `Page ${requestedPage} does not exist for section '${section}'. This section has ${totalPages} pages.`,
      }],
      isError: true,
    };
  }

  const headerLines = [
    `URL: ${parsedPage.url}`,
    `Section ${node!.address}: ${node!.heading} (page ${requestedPage} of ${totalPages}, ${fullContent.length} total chars)`,
    '',
  ];

  const footerLines: string[] = [];
  if (requestedPage < totalPages) {
    footerLines.push('', '---', `To continue reading, call again with section="${section}", page=${requestedPage + 1}.`);
  }
  if (node!.children.length > 0) {
    footerLines.push(`Or fetch a specific subsection like section="${node!.children[0].address}" for just that part.`);
  }

  return {
    content: [{
      type: 'text' as const,
      text: headerLines.join('\n') + pageText + footerLines.join('\n'),
    }],
  };
}
