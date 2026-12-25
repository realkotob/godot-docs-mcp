// The two tools against the live docs. Uses only the tool functions, so it also runs against older code.
import { describe, expect, it } from 'vitest';
import { getDocsPageForTerm, searchDocs } from '../src/utils';

const search = async (
  term: string,
  version?: Parameters<typeof searchDocs>[1],
) => (await searchDocs(term, version)).content[0].text.split('\n');
const get = async (term: string, section?: string) =>
  (await getDocsPageForTerm(term, 'stable', section)).content[0].text;
const BASE = 'https://docs.godotengine.org/en/stable';
const anchor = (cls: string, kind: string, name: string) =>
  `${BASE}/classes/class_${cls}.html#class-${cls}-${kind}-${name}`;

describe('members', () => {
  it('finds a method by its name', async () => {
    const lines = await search('move_and_slide');
    expect(lines.slice(0, 2)).toEqual([
      `CharacterBody2D.move_and_slide (method) - ${anchor('characterbody2d', 'method', 'move-and-slide')}`,
      `CharacterBody3D.move_and_slide (method) - ${anchor('characterbody3d', 'method', 'move-and-slide')}`,
    ]);
  });

  it.each([
    [
      'CharacterBody3D.move_and_slide',
      anchor('characterbody3d', 'method', 'move-and-slide'),
    ],
    ['Node3D.position', anchor('node3d', 'property', 'position')],
    [
      '@export_range',
      `${BASE}/classes/class_@gdscript.html#class-gdscript-annotation-export-range`,
    ],
    ['_ready', anchor('node', 'private-method', 'ready')],
  ])('%s is the first hit', async (term, url) => {
    expect((await search(term))[0]).toContain(url);
  });

  it('finds every class with a signal of that name', async () => {
    const text = (await search('body_entered')).join('\n');
    expect(text).toContain(anchor('area3d', 'signal', 'body-entered'));
    expect(text).toContain(anchor('rigidbody2d', 'signal', 'body-entered'));
  });
});

describe('titles', () => {
  it('puts the exact title first, numbers included', async () => {
    const lines = await search('Upgrading from Godot 4.7 to Godot 4.8');
    expect(lines[0]).toBe(
      `Upgrading from Godot 4.7 to Godot 4.8 - ${BASE}/tutorials/migrating/upgrading_to_godot_4.8.html`,
    );
    expect(await get('Upgrading from Godot 4.7 to Godot 4.8')).toContain(
      'upgrading_to_godot_4.8.html',
    );
  });

  it('understands a question', async () => {
    expect((await search('how to export for web'))[0]).toContain(
      '/tutorials/export/exporting_for_web.html',
    );
  });

  it('shows the class for a member it only inherits', async () => {
    expect((await search('CharacterBody3D.position'))[0]).toContain(
      '/classes/class_characterbody3d.html',
    );
  });

  it('forgives a typo in a class name with a number', async () => {
    expect((await search('CharcterBody3D')).join('\n')).toContain(
      '/classes/class_characterbody3d.html',
    );
  });

  it('knows a class written as two words', async () => {
    expect((await search('area 3d', '4.6'))[0]).toContain(
      '/en/4.6/classes/class_area3d.html',
    );
  });

  it('puts the class page first for a class name', async () => {
    expect((await search('CharacterBody3D'))[0]).toBe(
      `CharacterBody3D - ${BASE}/classes/class_characterbody3d.html`,
    );
  });

  it('shows at most 10 results and counts the rest', async () => {
    const lines = await search('node');
    expect(lines).toHaveLength(11);
    expect(lines[10]).toMatch(/^\d+ more$/);
  });

  it('finds pages in an older version', async () => {
    expect((await search('collision shapes', '4.6'))[0]).toContain('/en/4.6/');
  });

  it('says when there is nothing', async () => {
    expect(await search('__nothing__')).toEqual([
      'Failed to find any documentation for "__nothing__"',
    ]);
    expect(await get('__nothing__')).toBe(
      'Failed to find any documentation for "__nothing__"',
    );
  });
});

describe('member descriptions', () => {
  it('returns only the member', async () => {
    const text = await get('CharacterBody3D.move_and_slide');
    expect(text).toContain(
      anchor('characterbody3d', 'method', 'move-and-slide'),
    );
    expect(text).toContain('**move_and_slide**');
    expect(text).not.toContain('Sections:');
    expect(text.length).toBeLessThan(3000);
  });

  it('returns the property for its setter', async () => {
    expect(await get('Node3D.set_basis')).toContain(
      anchor('node3d', 'property', 'basis'),
    );
  });

  it('keeps setter and getter of a property, without the next one', async () => {
    const text = await get('Node3D.basis');
    expect(text).toContain('set_basis');
    expect(text).not.toContain('global_basis');
  });

  it('opens one of several and names the others', async () => {
    const text = await get('move_and_slide');
    expect(text).toContain(
      'Opened CharacterBody2D.move_and_slide (method). Also matching: CharacterBody3D.move_and_slide',
    );
  });

  it('names the class an inherited member comes from', async () => {
    const text = await get('CharacterBody3D.position');
    expect(text).toContain('CharacterBody3D inherits position from Node3D.');
    expect(text).toContain(anchor('node3d', 'property', 'position'));
  });

  it('says so when there is no such member', async () => {
    const result = await getDocsPageForTerm('Node3D.no_such_thing');
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      'Node3D has no member "no_such_thing"',
    );
  });

  it('takes an enum, a signal and a theme property', async () => {
    expect(await get('Node.ProcessMode')).toContain('PROCESS_MODE_DISABLED');
    expect(await get('Area3D.body_entered')).toContain('**body_entered**');
    expect(await get('Button.font_color')).toContain('**font_color**');
  });

  it('shows the whole page when a section is asked for', async () => {
    expect(await get('CharacterBody3D.move_and_slide', '1')).toContain(
      'Section 1:',
    );
  });
});

describe('URL and path input', () => {
  it.each([
    'https://docs.godotengine.org/en/stable/classes/class_node3d.html',
    '/en/stable/classes/class_node3d.html',
    'classes/class_node3d.html',
  ])('opens %s', async (term) => {
    expect(await get(term)).toContain(
      `URL: ${BASE}/classes/class_node3d.html\n`,
    );
  });

  it('opens the member of an anchor, with the version of the URL', async () => {
    const text = await get(
      'https://docs.godotengine.org/en/4.6/classes/class_%40gdscript.html#class-gdscript-annotation-export-range',
    );
    expect(text).toContain('/en/4.6/');
    expect(text).toContain('@export_range');
    expect(text).not.toContain('Sections:');
  });

  it('refuses other sites, unknown pages and unsupported versions', async () => {
    expect(await get('https://example.com/a.html')).toContain(
      'Only addresses of pages on docs.godotengine.org',
    );
    expect(await get('classes/class_nope.html')).toContain('There is no page');
    expect(
      await get(
        'https://docs.godotengine.org/en/4.3/classes/class_node3d.html',
      ),
    ).toContain('Version "4.3" is not supported. Supported: stable, latest');
  });
});

describe('pages', () => {
  it('returns a table of contents with nested members', async () => {
    const text = await get('node3d');
    expect(text).toContain(`URL: ${BASE}/classes/class_node3d.html`);
    expect(text).toContain('Sections:');
    expect(text).toContain('8. Property Descriptions');
    expect(text).toContain('8.0. basis');
    expect(text).not.toContain('0. (Introduction)');
  });

  it('returns sections', async () => {
    expect(await get('node3d', '0')).toContain('Section 0:');
    expect(await get('node3d', '8.0')).toContain('Section 8.0: basis');
    expect(await get('vectors_advanced', '1')).toContain('Section 1: Planes');
  });

  it('reports wrong section requests', async () => {
    expect(await get('node3d', '999')).toContain(
      "Section '999' does not exist",
    );
    expect(await get('node3d', 'abc')).toContain(
      "Invalid section format 'abc'",
    );
    const result = await getDocsPageForTerm('node3d', 'stable', undefined, 2);
    expect(result.content[0].text).toContain(
      "'page' parameter requires a 'section' parameter",
    );
  });

  it('is lean: no link targets inside the docs, no heading anchors, no backslashes', async () => {
    for (const section of ['1', '4']) {
      const text = await get('CharacterBody3D', section);
      expect(text).not.toMatch(/\]\((?!https?:)/);
      expect(text).not.toContain('Link to this heading');
      expect(text).not.toContain('\\_');
    }
    expect(await get('CharacterBody3D', '4')).toContain('| --- | --- |');
  });
});
