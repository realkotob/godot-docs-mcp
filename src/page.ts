/** Turns a docs page into lean Markdown, split into sections and members. */

import { createDocument } from '@mixmark-io/domino';
import TurndownService from 'turndown';
import { gfm } from '@joplin/turndown-plugin-gfm';

/** The part of the DOM used here (the global `Element` of a Worker is something else) */
export interface El {
  tagName: string;
  id: string;
  className: string;
  textContent: string | null;
  children: { length: number; [index: number]: El };
  childNodes: { length: number; [index: number]: El };
  firstChild: El | null;
  nextElementSibling: El | null;
  parentNode: El | null;
  nodeType: number;
  nodeValue: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): El | null;
  querySelectorAll(selector: string): { length: number; [index: number]: El };
  cloneNode(deep: boolean): El;
  appendChild(child: El): El;
  insertBefore(child: El, before: El): El;
  replaceChild(child: El, old: El): El;
  removeChild(child: El): El;
}

export interface Doc extends El {
  createElement(tag: string): El;
  createTextNode(text: string): El;
  getElementById(id: string): El | null;
}

type HeadingNode = {
  address: string;
  heading: string;
  level: number;
  content: string;
  lineCount: number;
  charCount: number;
  children: HeadingNode[];
};

export type ParsedPage = {
  url: string;
  title: string;
  description: string;
  root: HeadingNode[];
  totalLines: number;
  totalChars: number;
};

export const PAGE_SIZE = 10_000;

const turndownService = new TurndownService({
  hr: '---',
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
});
turndownService.use(gfm);

turndownService.escape = (text) => text; // identifiers stay readable: get_floor_angle, not get\_floor\_angle
turndownService.addRule('codeBlock', {
  filter: 'pre',
  replacement: (_, node) => {
    // Sphinx puts the language on a wrapper: <div class="highlight-gdscript"><div class="highlight"><pre>
    const pre = node as unknown as El;
    const language =
      /highlight-(\w+)/.exec(
        pre.parentNode?.parentNode?.className ?? '',
      )?.[1] ?? '';
    const code = (pre.textContent ?? '').replace(/\n+$/, '');
    return `\n\n\`\`\`${language === 'default' ? '' : language}\n${code}\n\`\`\`\n\n`;
  },
});

const all = (el: El, selector: string): El[] =>
  Array.from(el.querySelectorAll(selector));

const remove = (el: El) => el.parentNode?.removeChild(el);

function unwrap(el: El) {
  while (el.firstChild) el.parentNode?.insertBefore(el.firstChild, el);
  remove(el);
}

/** Removes what an AI reader has no use for: link targets inside the docs, heading anchors, pictures, tab bars. */
function trim(main: El, doc: Doc) {
  for (const el of all(main, 'a.headerlink, [role="tablist"]')) remove(el);
  for (const image of all(main, 'img')) {
    const alt = image.getAttribute('alt') ?? '';
    // Most alt texts are only the file name
    if (alt && !alt.includes('/'))
      image.parentNode?.replaceChild(doc.createTextNode(`[${alt}]`), image);
    else remove(image);
  }
  for (const link of all(main, 'a')) {
    if (link.textContent?.trim() === '🔗') remove(link);
    else if (!/^https?:/.test(link.getAttribute('href') ?? '')) unwrap(link);
  }
}

/** Only the article: parsing the navigation around it would cost more than the rest of the page */
export function articleOf(html: string): string {
  const start = html.indexOf('<div role="main"');
  if (start < 0) return html;
  const end = html.indexOf('<footer', start);
  // A real copy: a slice would keep the whole page in memory while it is cached
  return new TextDecoder().decode(
    new TextEncoder().encode(html.slice(start, end < 0 ? undefined : end)),
  );
}

function load(article: string): { doc: Doc; main: El | null } {
  const doc = createDocument(article) as unknown as Doc;
  const main = doc.querySelector('div[role="main"]');
  if (main) trim(main, doc);
  return { doc, main };
}

/**
 * Convert an array of DOM elements to markdown by wrapping them in a temp container.
 * We pass DOM nodes (not strings) to Turndown so it uses domino's DOM instead of
 * trying to access the browser's `document` (which doesn't exist in Workers).
 */
function elementsToMarkdown(elements: El[], doc: Doc): string {
  if (elements.length === 0) return '';
  const container = doc.createElement('div');
  for (const el of elements) {
    container.appendChild(el.cloneNode(true));
  }
  return turndownService.turndown(container as never).trim();
}

/**
 * Convert a single DOM element to markdown.
 * Must pass the DOM node directly, not outerHTML string.
 */
function elementToMarkdown(element: El, doc: Doc): string {
  // Wrap in a container to avoid losing the element itself
  const container = doc.createElement('div');
  container.appendChild(element.cloneNode(true));
  return turndownService.turndown(container as never).trim();
}

/**
 * Get children of an element as an array (domino NodeList isn't iterable).
 */
function childArray(el: El): El[] {
  const result: El[] = [];
  for (let i = 0; i < el.children.length; i++) {
    result.push(el.children[i]);
  }
  return result;
}

/**
 * Split a section's children on <hr class="classref-item-separator"> elements
 * to find individual property/method subsections.
 */
function splitOnItemSeparators(
  sectionEl: El,
): { heading: string; elements: El[] }[] {
  const children = childArray(sectionEl);
  const groups: { heading: string; elements: El[] }[] = [];
  let currentElements: El[] = [];
  let isFirstGroup = true;

  for (const child of children) {
    // Skip the H2 heading (it belongs to the parent section, not subsections)
    if (isFirstGroup && child.tagName === 'H2') {
      continue;
    }

    // Split on item separators
    if (
      child.tagName === 'HR' &&
      child.className.includes('classref-item-separator')
    ) {
      if (currentElements.length > 0) {
        const heading = extractItemName(currentElements);
        groups.push({ heading, elements: currentElements });
        currentElements = [];
        isFirstGroup = false;
      }
      continue;
    }

    currentElements.push(child);
  }

  // Don't forget the last group
  if (currentElements.length > 0) {
    const heading = extractItemName(currentElements);
    groups.push({ heading, elements: currentElements });
  }

  return groups;
}

/**
 * Extract the item name from the first classref-* element in a group.
 * Handles: classref-property, classref-method, classref-signal,
 * classref-enumeration, classref-constant
 */
function extractItemName(elements: El[]): string {
  for (const el of elements) {
    const cls = el.className;

    // Properties, methods, signals: name is in <strong>
    if (
      cls.includes('classref-property') ||
      cls.includes('classref-method') ||
      cls.includes('classref-signal')
    ) {
      const strong = el.querySelector('strong');
      if (strong) return strong.textContent?.trim() || '(unnamed)';
      const text = el.textContent?.trim() || '(unnamed)';
      return text.slice(0, 50);
    }

    // Enumerations: "enum ProcessMode:" or "flags ProcessThreadMessages:" → extract name
    if (
      cls.includes('classref-enumeration') &&
      !cls.includes('classref-enumeration-constant')
    ) {
      const text = el.textContent?.trim() || '';
      // Format: "enum ProcessMode: 🔗" or "flags ProcessThreadMessages: 🔗"
      const match = text.match(/^(?:enum|flags)\s+(\S+)/);
      if (match) return match[1].replace(/:$/, '');
      return text.slice(0, 50) || '(unnamed)';
    }

    // Constants: "NOTIFICATION_ENTER_TREE = 10 🔗" → extract name
    if (cls.includes('classref-constant')) {
      const text = el.textContent?.trim() || '';
      const match = text.match(/^(\S+)/);
      if (match) return match[1];
      return text.slice(0, 50) || '(unnamed)';
    }
  }
  return '(unnamed)';
}

/**
 * Parse the article into a structured ParsedPage with heading tree.
 * Sections are identified from the DOM structure, not from markdown headings.
 * Each section/subsection is converted to markdown individually (many small
 * Turndown calls are faster than one large call in the Workers runtime).
 */
export function parsePage(article: string, url: string): ParsedPage {
  const { doc, main } = load(article);

  if (!main) {
    const markdown = turndownService.turndown(article).trim();
    return {
      url,
      title: '',
      description: '',
      root: [
        {
          address: '0',
          heading: '(Full Page)',
          level: 1,
          content: markdown,
          lineCount: markdown.split('\n').length,
          charCount: markdown.length,
          children: [],
        },
      ],
      totalLines: markdown.split('\n').length,
      totalChars: markdown.length,
    };
  }

  // Find the main content section (e.g., <section id="node3d">)
  const mainSection = main.querySelector('section[id]');
  const container = mainSection || main;
  const children = childArray(container);

  const root: HeadingNode[] = [];
  let title = '';
  let description = '';

  // Collect intro elements (everything before the first <section> child)
  const introElements: El[] = [];
  let sectionStartIdx = 0;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.tagName === 'SECTION') {
      sectionStartIdx = i;
      break;
    }
    if (child.tagName === 'H1') {
      title = child.textContent?.trim() || '';
    }
    introElements.push(child);
    sectionStartIdx = i + 1;
  }

  // Build Introduction section (section 0)
  if (introElements.length > 0) {
    const introMarkdown = elementsToMarkdown(introElements, doc);
    root.push({
      address: '0',
      heading: '(Introduction)',
      level: 2,
      content: introMarkdown,
      lineCount: introMarkdown.split('\n').length,
      charCount: introMarkdown.length,
      children: [],
    });
  }

  // Process remaining children: <section> elements and <hr> separators
  for (let i = sectionStartIdx; i < children.length; i++) {
    const child = children[i];

    // Skip section-level separators between top-level sections
    if (child.tagName === 'HR') continue;

    // Skip non-section elements
    if (child.tagName !== 'SECTION') continue;

    const sectionId = child.id || '';
    const h2 = child.querySelector('h2');
    const sectionHeading = h2?.textContent?.trim() || sectionId || '(Untitled)';
    const sectionAddress = `${root.length}`;

    // Only split into subsections if this section contains named items (properties/methods/signals)
    // Check direct children only (not deep descendants) to avoid matching
    // items from sibling sections that are nested under the same parent
    const directChildren = childArray(child);
    const hasNamedItems =
      directChildren.some(
        (c) =>
          c.className?.includes('classref-property') ||
          c.className?.includes('classref-method') ||
          c.className?.includes('classref-signal') ||
          c.className?.includes('classref-enumeration') ||
          c.className?.includes('classref-constant'),
      ) &&
      directChildren.some(
        (c) =>
          c.tagName === 'HR' &&
          c.className?.includes('classref-item-separator'),
      );

    if (hasNamedItems) {
      // Split into subsections
      const subsections = splitOnItemSeparators(child);

      // The parent section's own content is the H2 heading only (rendered as markdown)
      const h2Markdown = h2 ? elementToMarkdown(h2, doc) : sectionHeading;

      // Build children
      const childNodes: HeadingNode[] = [];
      let totalContent = h2Markdown;

      for (let j = 0; j < subsections.length; j++) {
        const sub = subsections[j];
        const subMarkdown = elementsToMarkdown(sub.elements, doc);
        const childAddress = `${sectionAddress}.${j}`;

        childNodes.push({
          address: childAddress,
          heading: sub.heading,
          level: 3,
          content: subMarkdown,
          lineCount: subMarkdown.split('\n').length,
          charCount: subMarkdown.length,
          children: [],
        });

        totalContent += '\n\n' + subMarkdown;
      }

      root.push({
        address: sectionAddress,
        heading: sectionHeading,
        level: 2,
        content: h2Markdown,
        lineCount: totalContent.split('\n').length,
        charCount: totalContent.length,
        children: childNodes,
      });
    } else {
      // No subsections - convert entire section to markdown
      const sectionMarkdown = elementToMarkdown(child, doc);

      root.push({
        address: sectionAddress,
        heading: sectionHeading,
        level: 2,
        content: sectionMarkdown,
        lineCount: sectionMarkdown.split('\n').length,
        charCount: sectionMarkdown.length,
        children: [],
      });
    }

    // Extract description from the "description" section
    if (sectionId === 'description' && !description) {
      const paragraphs = child.querySelectorAll('p');
      for (let p = 0; p < paragraphs.length; p++) {
        const text = paragraphs[p].textContent?.trim();
        if (text && text.length > 0) {
          description = text.length > 300 ? text.slice(0, 297) + '...' : text;
          break;
        }
      }
    }
  }

  // Calculate totals from all sections
  let totalChars = 0;
  let totalLines = 0;
  for (const node of root) {
    const fullContent = getFullContent(node);
    totalChars += fullContent.length;
    totalLines += fullContent.split('\n').length;
  }

  return {
    url,
    title,
    description,
    root,
    totalLines,
    totalChars,
  };
}

const MEMBER_HEAD =
  /classref-(property|method|signal|enumeration|constant|annotation|themeproperty)\b/;

/**
 * One member's own text: the element with the anchor and what follows it, up to the next member.
 * An enumeration keeps its values.
 */
export function memberMarkdown(article: string, anchor: string): string | null {
  const { doc } = load(article);
  const start = doc.getElementById(anchor);
  if (!start) return null;
  const isEnum = /classref-enumeration(?!-)/.test(start.className);
  const found = [start];
  for (
    let el = start.nextElementSibling;
    el && el.tagName !== 'HR';
    el = el.nextElementSibling
  ) {
    const head = el.tagName === 'P' && MEMBER_HEAD.test(el.className);
    if (
      head &&
      !(isEnum && el.className.includes('classref-enumeration-constant'))
    )
      break;
    found.push(el);
  }
  return elementsToMarkdown(found, doc);
}

/** The ancestors of a class, nearest first, from the "Inherits:" line of its page */
export function inheritsOf(article: string): string[] {
  const line =
    /<p><strong>Inherits:<\/strong>(.*?)<\/p>/s.exec(article)?.[1] ?? '';
  return line
    .replace(/<[^>]*>/g, '')
    .split('&lt;')
    .map((name) => name.trim())
    .filter(Boolean);
}

// --- Section navigation ---

export function resolveSection(
  root: HeadingNode[],
  address: string,
): HeadingNode | null {
  const parts = address.split('.').map(Number);
  if (parts.some(isNaN)) return null;

  let current: HeadingNode[] = root;
  let node: HeadingNode | null = null;

  for (const idx of parts) {
    if (idx < 0 || idx >= current.length) return null;
    node = current[idx];
    current = node.children;
  }

  return node;
}

export function getFullContent(node: HeadingNode): string {
  if (node.children.length === 0) return node.content;

  const parts = [node.content];
  for (const child of node.children) {
    parts.push(getFullContent(child));
  }
  return parts.join('\n\n');
}

export function formatToc(nodes: HeadingNode[], indent: number = 0): string {
  const lines: string[] = [];
  const prefix = '  '.repeat(indent);

  for (const node of nodes) {
    lines.push(
      `${prefix}${node.address}. ${node.heading} - ${node.lineCount} lines, ${node.charCount} chars`,
    );
    if (node.children.length > 0) {
      lines.push(formatToc(node.children, indent + 1));
    }
  }

  return lines.join('\n');
}

export function paginateContent(
  content: string,
  page: number,
): { text: string; totalPages: number } {
  const totalPages = Math.ceil(content.length / PAGE_SIZE);
  if (totalPages <= 1) {
    return { text: content, totalPages: 1 };
  }

  const nominalStart = (page - 1) * PAGE_SIZE;
  const nominalEnd = page * PAGE_SIZE;

  // Adjust to line boundaries
  let start = nominalStart;
  if (page > 1) {
    const prevNewline = content.lastIndexOf('\n', nominalStart);
    start = prevNewline >= 0 ? prevNewline + 1 : nominalStart;
  }

  let end = nominalEnd;
  if (page < totalPages) {
    const nextNewline = content.indexOf('\n', nominalEnd);
    end = nextNewline >= 0 ? nextNewline : nominalEnd;
  } else {
    end = content.length;
  }

  return { text: content.slice(start, end), totalPages };
}
