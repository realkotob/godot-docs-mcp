// Parts that need no network
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../wrangler.jsonc?raw';
import {
  anchorOf,
  parseInventory,
  parseSearchIndex,
} from '../scripts/parse-docs';
import { pickVersions } from '../scripts/pick-versions';
import { AgeCache, fetchText, MAX_AGE_MS } from '../src/fetch';
import worker from '../src/index';
import { articleOf, inheritsOf, memberMarkdown, parsePage } from '../src/page';

const list = (...slugs: string[]) =>
  slugs.map((slug) => ({ slug, built: true }));
const now = ['stable', 'latest', '4.8', '4.7', '4.6'];

describe('versions: stable, latest and the newest three', () => {
  it('changes nothing without a new version, and does not bring old ones back', () => {
    expect(
      pickVersions(
        now,
        list('stable', 'latest', '4.8', '4.7', '4.6', '4.5', '4.3', '3.6'),
      ),
    ).toEqual(now);
  });
  it('adds a new one and drops the oldest', () => {
    expect(pickVersions(now, list('stable', '4.9'))).toEqual([
      'stable',
      'latest',
      '4.9',
      '4.8',
      '4.7',
    ]);
  });
  it('sorts by number: 4.10 is after 4.9, and 5.0 after that', () => {
    expect(pickVersions(now, list('stable', '4.9', '4.10'))).toEqual([
      'stable',
      'latest',
      '4.10',
      '4.9',
      '4.8',
    ]);
    expect(pickVersions(now, list('stable', '5.0', '4.10'))).toEqual([
      'stable',
      'latest',
      '5.0',
      '4.10',
      '4.8',
    ]);
  });
  it('ignores unbuilt versions and odd names', () => {
    const listed = [
      ...list('stable', 'some-branch', '4.9.1'),
      { slug: '4.9', built: false },
    ];
    expect(pickVersions(now, listed)).toEqual(now);
  });
  it('refuses a broken list', () => {
    for (const broken of [undefined, [], list('4.9')]) {
      expect(() => pickVersions(now, broken)).toThrow('Nothing changed');
    }
  });
});

describe('the lists made from the docs', () => {
  const searchIndex = `Search.setIndex(${JSON.stringify({
    docnames: [
      'classes/class_@gdscript',
      'classes/class_node',
      'tutorials/export',
    ],
    titles: ['&#64;GDScript', 'Node', 'Exporting &amp; <code>more</code>'],
  })})`;
  const pages = parseSearchIndex(searchIndex);

  it('keeps names and plain titles', () => {
    expect(pages).toEqual([
      ['classes/class_@gdscript', '@GDScript'],
      ['classes/class_node', 'Node'],
      ['tutorials/export', 'Exporting & more'],
    ]);
  });

  it('keeps the members of every kind whose link can be rebuilt', () => {
    const line = (label: string, page: string, hash = anchorOf(label)) =>
      `${label} std:label -1 classes/${page}.html#${hash} -`;
    const members = parseInventory(
      [
        line('class_@gdscript_annotation_@export_range', 'class_%40gdscript'),
        line('class_node_private_method__ready', 'class_node'),
        line('class_node_constant_notification_ready', 'class_node'),
        line('enum_node_processmode', 'class_node'),
        line('class_node_method_odd', 'class_node', 'somewhere-else'),
        line('class_node_operator_neq_variant', 'class_node'),
        line('class_node', 'class_node'),
        line('doc_export', 'class_node'),
      ].join('\n'),
      pages,
    );
    expect(members).toEqual({
      '@GDScript': { annotation: '@export_range' },
      Node: {
        private_method: '_ready',
        constant: 'NOTIFICATION_READY',
        enum: 'processmode',
      },
    });
  });
});

const SAMPLE = `<html><nav><a href="x.html">menu</a></nav><div role="main"><section id="thing">
<h1>Thing<a class="headerlink" href="#thing" title="Link to this heading">#</a></h1>
<p><strong>Inherits:</strong> <a class="reference internal" href="a.html">Node3D</a> <strong>&lt;</strong> <a class="reference internal" href="b.html">Node</a></p>
<section id="use"><h2>Use<a class="headerlink" href="#use">#</a></h2>
<p>Call <a class="reference internal" href="#m"><span>get_floor_angle()</span></a>, see
<a class="reference external" href="https://example.com/demo">the demo</a>. <img src="p.png" alt="../_images/p.png"></p>
<div class="highlight-gdscript notranslate"><div class="highlight"><pre><span>var a_b = [1]</span>
<span>    print(a_b)</span>
</pre></div></div>
<table><thead><tr><th><p>Name</p></th><th><p>Operator</p></th></tr></thead>
<tbody><tr><td><p>a_b</p></td><td><p>x | y</p></td></tr></tbody></table></section>
<section id="m"><h2>Methods</h2>
<p class="classref-method" id="class-thing-method-one"><strong>one</strong>() <a class="reference internal" href="#class-thing-method-one">🔗</a></p><p>First.</p>
<hr class="classref-item-separator">
<p class="classref-method" id="class-thing-method-two"><strong>two</strong>()</p><p>Second.</p></section>
</section></div><footer>footer text</footer></html>`;

describe('lean text', () => {
  const page = parsePage(articleOf(SAMPLE), 'u');
  const use = page.root[1].content;

  it('keeps code blocks, tables and external links', () => {
    expect(use).toContain('```gdscript\nvar a_b = [1]\n    print(a_b)\n```');
    expect(use).toContain(
      '| Name | Operator |\n| --- | --- |\n| a_b | x \\| y |',
    );
    expect(use).toContain('[the demo](https://example.com/demo)');
  });
  it('drops internal link targets, anchors, pictures, backslashes and the surroundings', () => {
    expect(use).toContain('Call get_floor_angle(), see');
    const everything = page.root.map((node) => node.content).join('\n');
    expect(everything).not.toMatch(/\]\(#|🔗|\\_|_images|menu|footer text/);
    expect(page.title).toBe('Thing');
    expect(use.startsWith('## Use\n')).toBe(true);
  });
  it('cuts out one member and reads the ancestors', () => {
    const one = memberMarkdown(articleOf(SAMPLE), 'class-thing-method-one');
    expect(one).toContain('First.');
    expect(one).not.toContain('two');
    expect(inheritsOf(articleOf(SAMPLE))).toEqual(['Node3D', 'Node']);
  });
});

describe('page cache', () => {
  it('forgets entries after its age limit', () => {
    const cache = new AgeCache<string>(100);
    cache.set('a', 'A', 1, 0);
    expect(cache.get('a', MAX_AGE_MS - 1)).toBe('A');
    expect(cache.get('a', MAX_AGE_MS)).toBeUndefined();
  });
  it('drops the oldest entries above its size limit', () => {
    const cache = new AgeCache<string>(10);
    cache.set('a', 'A', 6, 0);
    cache.set('b', 'B', 4, 0);
    cache.set('c', 'C', 5, 0);
    expect([cache.get('a', 1), cache.get('b', 1), cache.get('c', 1)]).toEqual([
      undefined,
      'B',
      'C',
    ]);
  });
});

describe('fetching a page', () => {
  afterEach(() => vi.restoreAllMocks());
  const answers = (...all: (Response | Error)[]) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      const next = all.shift();
      if (next instanceof Error) throw next;
      return next as Response;
    });

  it('tries once more after a failure', async () => {
    const spy = answers(
      new Response('no', { status: 503 }),
      new Response('yes'),
    );
    expect(await fetchText('https://x')).toBe('yes');
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it('gives a clear error after the second failure', async () => {
    answers(new Error('connection lost'), new Error('connection lost'));
    await expect(fetchText('https://x')).rejects.toThrow(
      '(tried twice): Error: connection lost',
    );
  });
  it('does not repeat a 404', async () => {
    const spy = answers(new Response('no', { status: 404 }));
    await expect(fetchText('https://x')).rejects.toThrow('404');
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it('times out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason),
          ),
        ),
    );
    await expect(fetchText('https://x', 20)).rejects.toThrow(
      'timed out after 0.02 s',
    );
  });
});

describe('rate limit', () => {
  const KEY = 'dummy-key-for-tests';
  // Both limiters refuse, so nothing reaches the MCP server and the answer says which one was asked
  const limiter = () => ({
    limit: vi.fn(async (_: { key: string }) => ({ success: false })),
  });
  async function call(secret: string | undefined, authorization?: string) {
    const env = {
      MCP_API_KEY: secret,
      MCP_RATE_LIMITER: limiter(),
      MCP_RATE_LIMITER_KEYED: limiter(),
    };
    const headers: Record<string, string> = { 'cf-connecting-ip': '1.2.3.4' };
    if (authorization) headers.authorization = authorization;
    const response = await worker.fetch(
      new Request('https://x/mcp', { method: 'POST', headers }),
      env as never,
      null as never,
    );
    const keyed = env.MCP_RATE_LIMITER_KEYED.limit.mock.calls;
    const open = env.MCP_RATE_LIMITER.limit.mock.calls;
    return { response, keyed, open, text: await response.text() };
  }

  it.each([
    ['no key', KEY, undefined],
    ['a wrong key', KEY, 'Bearer wrong'],
    ['no secret on the server', undefined, `Bearer ${KEY}`],
  ])('%s: the public limit, per IP', async (_, secret, authorization) => {
    const { response, keyed, open, text } = await call(secret, authorization);
    expect(keyed).toEqual([]);
    expect(open).toEqual([[{ key: '1.2.3.4' }]]);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(text).toContain('without an API key');
  });

  it('the right key: the higher limit, per key', async () => {
    const { keyed, open, text } = await call(KEY, `Bearer ${KEY}`);
    expect(open).toEqual([]);
    expect(keyed).toHaveLength(1);
    expect(keyed[0][0].key).toMatch(/^key:/);
    expect(keyed[0][0].key).not.toContain(KEY);
    expect(text).toContain('with an API key');
  });

  it.each([
    [`Bearer ${KEY}`, 'accepted'],
    ['Bearer wrong', 'none'],
  ])('says whether it knows a key (%s)', async (authorization, answer) => {
    const response = await worker.fetch(
      new Request('https://x/mcp', { headers: { authorization } }),
      { MCP_API_KEY: KEY } as never,
      null as never,
    );
    expect(response.headers.get('X-Api-Key')).toBe(answer);
  });

  it('allows 15 without a key and 120 with one', () => {
    const limits = [
      ...config.matchAll(
        /"name": "(\w+)",\s*"namespace_id": "\d+",\s*"simple": \{\s*"limit": (\d+)/g,
      ),
    ];
    expect(limits.map((m) => [m[1], Number(m[2])])).toEqual([
      ['MCP_RATE_LIMITER', 15],
      ['MCP_RATE_LIMITER_KEYED', 120],
    ]);
  });
});
