import { describe, expect, it } from 'vitest';
import { getDocsPageForTerm, searchDocs } from '../src/utils';

describe('searching for docs', () => {
  it('responds with no results', async () => {
    const results = await searchDocs('__nothing__');
    expect(results).toMatchObject({
      content: [
        {
          text: 'Failed to find any documentation for "__nothing__"',
          type: 'text',
        },
      ],
    });
  });

  it('responds with results', async () => {
    const results = await searchDocs('node3d');
    expect(results).toMatchObject({
      content: [
        {
          type: 'text',
          text: [
            'https://docs.godotengine.org/en/stable/classes/class_node3d.html',
            'https://docs.godotengine.org/en/stable/classes/class_node2d.html',
          ].join(`\n`),
        },
      ],
    });
  });

  it('finds pages that are new in 4.8', async () => {
    for (const version of ['stable', '4.8'] as const) {
      const results = await searchDocs('upgrading_to_godot_4.8', version);
      expect(results.content[0].text).toContain(
        `https://docs.godotengine.org/en/${version}/tutorials/migrating/upgrading_to_godot_4.8.html`,
      );
    }
  });

  it('responds with results 2', async () => {
    const results = await searchDocs('collision');
    expect(results).toMatchObject({
      content: [
        {
          type: 'text',
          text: [
            'https://docs.godotengine.org/en/stable/tutorials/3d/particles/collision.html',
            'https://docs.godotengine.org/en/stable/tutorials/physics/collision_shapes_2d.html',
            'https://docs.godotengine.org/en/stable/tutorials/physics/collision_shapes_3d.html',
          ].join(`\n`),
        },
      ],
    });
  });

  it('responds with results 3', async () => {
    const results = await searchDocs('collision', '4.4');
    expect(results).toMatchObject({
      content: [
        {
          type: 'text',
          text: [
            'https://docs.godotengine.org/en/4.4/tutorials/3d/particles/collision.html',
            'https://docs.godotengine.org/en/4.4/tutorials/physics/collision_shapes_2d.html',
            'https://docs.godotengine.org/en/4.4/tutorials/physics/collision_shapes_3d.html',
          ].join(`\n`),
        },
      ],
    });
  });

  it('responds with results 4', async () => {
    const results = await searchDocs('area 3d', '4.6');
    expect(results).toMatchObject({
      content: [
        {
          type: 'text',
          text: [
            'https://docs.godotengine.org/en/4.6/tutorials/physics/using_area_2d.html',
            'https://docs.godotengine.org/en/4.6/tutorials/navigation/navigation_different_actor_area_access.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/3d_antialiasing.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/3d_text.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/3d_rendering_limitations.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/introduction_to_3d.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/standard_material_3d.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/creating_a_3d_particle_system.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/csg_tools.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/mesh_lod.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/occlusion_culling.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/attractors.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/collision.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/properties.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/subemitters.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/trails.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/turbulence.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/resolution_scaling.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/spring_arm.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/using_decals.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/using_gridmaps.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/using_transforms.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/visibility_ranges.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/volumetric_fog.html',
            'https://docs.godotengine.org/en/4.6/tutorials/navigation/navigation_introduction_3d.html',
            'https://docs.godotengine.org/en/4.6/tutorials/performance/optimizing_3d_performance.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/faking_global_illumination.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/high_dynamic_range.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/lights_and_shadows.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/complex_shapes.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/procedural_geometry/arraymesh.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/procedural_geometry/immediatemesh.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/procedural_geometry/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/procedural_geometry/meshdatatool.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/procedural_geometry/surfacetool.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/variable_rate_shading.html',
            'https://docs.godotengine.org/en/4.6/tutorials/physics/collision_shapes_3d.html',
            'https://docs.godotengine.org/en/4.6/tutorials/plugins/editor/3d_gizmos.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/environment_and_post_processing.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/introduction_to_global_illumination.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/reflection_probes.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/using_sdfgi.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/particles/process_material_properties.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/using_multi_mesh_instance.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/exporting_3d_scenes.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/retargeting_3d_skeletons.html',
            'https://docs.godotengine.org/en/4.6/tutorials/physics/interpolation/2d_and_3d_physics_interpolation.html',
            'https://docs.godotengine.org/en/4.6/tutorials/shaders/your_first_shader/your_first_3d_shader.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/01.game_setup.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/going_further.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/using_lightmap_gi.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/global_illumination/using_voxel_gi.html',
            'https://docs.godotengine.org/en/4.6/tutorials/3d/physical_light_and_camera_units.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/index.html',
            'https://docs.godotengine.org/en/4.6/tutorials/shaders/your_first_shader/your_second_3d_shader.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/02.player_input.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/04.mob_scene.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/05.spawning_mobs.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/07.killing_player.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/09.adding_animations.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/import_configuration.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/03.player_movement_code.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/06.jump_and_squash.html',
            'https://docs.godotengine.org/en/4.6/getting_started/first_3d_game/08.score_and_replay.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/advanced_import_settings.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/model_export_considerations.html',
            'https://docs.godotengine.org/en/4.6/tutorials/assets_pipeline/importing_3d_scenes/node_type_customization.html',
            'https://docs.godotengine.org/en/4.6/tutorials/best_practices/what_are_godot_classes.html',
          ].join(`\n`),
        },
      ],
    });
  });
});

describe('getting docs for page by term', () => {
  it('responds with no results', async () => {
    const results = await getDocsPageForTerm('__nothing__');
    expect(results).toMatchObject({
      content: [
        {
          text: 'Failed to find any documentation for "__nothing__"',
          type: 'text',
        },
      ],
    });
  });

  it('returns TOC when no section is provided', async () => {
    const results = await getDocsPageForTerm('node3d');
    const text = results.content[0].text;
    expect(text).toContain('URL: https://docs.godotengine.org/en/stable/classes/class_node3d.html');
    expect(text).toContain('Total size:');
    expect(text).toContain('Node3D'); // intro content inline
    expect(text).toContain('Sections:');
    expect(text).toContain('To fetch a section');
    expect(text).not.toContain('0. (Introduction)'); // intro excluded from TOC listing
  });

  it('returns section content when section "0" is provided', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', '0');
    const text = results.content[0].text;
    expect(text).toContain('URL: https://docs.godotengine.org/en/stable/classes/class_node3d.html');
    expect(text).toContain('Section 0:');
    expect(text).toContain('Node3D');
  });

  it('returns section content for H2 section', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', '1');
    const text = results.content[0].text;
    expect(text).toContain('URL:');
    expect(text).toContain('Section 1:');
  });

  it('returns error for out-of-range section', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', '999');
    expect(results.isError).toBe(true);
    expect(results.content[0].text).toContain("Section '999' does not exist");
  });

  it('returns error for invalid section format', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', 'abc');
    expect(results.isError).toBe(true);
    expect(results.content[0].text).toContain("Invalid section format 'abc'");
  });

  it('returns error when page is provided without section', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', undefined, 2);
    expect(results.isError).toBe(true);
    expect(results.content[0].text).toContain("'page' parameter requires a 'section' parameter");
  });

  it('returns nested subsection content via dot notation', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', '8.0');
    const text = results.content[0].text;
    expect(text).toContain('Section 8.0: basis');
    expect(text).toContain('set\\_basis');
    expect(text).not.toContain('global_basis'); // should only be the basis property
  });

  it('TOC includes nested subsections for Property Descriptions', async () => {
    const results = await getDocsPageForTerm('node3d');
    const text = results.content[0].text;
    expect(text).toContain('8. Property Descriptions');
    expect(text).toContain('8.0. basis');
    expect(text).toContain('8.1. global_basis');
  });

  it('TOC includes nested subsections for Method Descriptions', async () => {
    const results = await getDocsPageForTerm('node3d');
    const text = results.content[0].text;
    expect(text).toContain('9. Method Descriptions');
    expect(text).toContain('9.0. add_gizmo');
  });

  it('returns clean markdown for Methods table (no raw HTML)', async () => {
    const results = await getDocsPageForTerm('node3d', 'stable', '4');
    const text = results.content[0].text;
    expect(text).toContain('| --- | --- |'); // GFM table separator
    expect(text).not.toContain('<table'); // no raw HTML
    expect(text).not.toContain('<tr'); // no raw HTML
  });
});

describe('getting docs for tutorial pages', () => {
  it('returns TOC for vectors_advanced', async () => {
    const results = await getDocsPageForTerm('vectors_advanced');
    const text = results.content[0].text;
    expect(text).toContain('URL: https://docs.godotengine.org/en/stable/tutorials/math/vectors_advanced.html');
    expect(text).toContain('Advanced vector math');
    expect(text).toContain('Sections:');
    expect(text).toContain('1. Planes');
    expect(text).toContain('2. Collision detection in 3D');
    expect(text).not.toContain('0. (Introduction)');
  });

  it('returns section content for vectors_advanced', async () => {
    const results = await getDocsPageForTerm('vectors_advanced', 'stable', '1');
    const text = results.content[0].text;
    expect(text).toContain('Section 1: Planes');
    expect(text).toContain('plane');
  });

  it('returns TOC for using_decals', async () => {
    const results = await getDocsPageForTerm('using_decals');
    const text = results.content[0].text;
    expect(text).toContain('URL: https://docs.godotengine.org/en/stable/tutorials/3d/using_decals.html');
    expect(text).toContain('Using decals');
    expect(text).toContain('Sections:');
    expect(text).toContain('1. Use cases');
    expect(text).toContain('Decal');
    expect(text).not.toContain('0. (Introduction)');
  });

  it('returns section content for using_decals', async () => {
    const results = await getDocsPageForTerm('using_decals', 'stable', '1');
    const text = results.content[0].text;
    expect(text).toContain('Section 1: Use cases');
  });
});
