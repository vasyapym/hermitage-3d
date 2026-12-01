# sq-hq-look — ruling §§2.3–2.5 and riders 1–2; R1–R4 final geometry.
# Deterministic geometry-only kit; world-space vertices, identity object transforms.
# Blender (x, y, z) maps to glTF (x, z, -y). Python holds pinned data.
import json
import math
import os
import random
import sys

import bmesh
import bpy

SEED = 20261119
random.seed(SEED)


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = None
    for i, arg in enumerate(argv):
        if arg == '--out':
            out = argv[i + 1]
    if not out:
        raise SystemExit('usage: blender -b -P build_square_kit.py -- --out <dir>')
    return os.path.abspath(out)


def placeholder(name, base, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0.0
    # Measured (probes/col-test3.py + col-test4.py): the 4.2.23 exporter's material-split
    # path drops a mesh colour attribute to white ubyte unless the slot's material graph
    # references it — the Color Attribute node carries the byte-layer values through.
    # Runtime-neutral: the mount binds every slot away by name (the bind law).
    attr = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'COL'
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def srgb(c):
    # The 4.2.23 exporter linearizes the byte colour layer's sRGB values (measured:
    # probes/col-test2.py, B_srgb_byte round-trip); authoring the encoded form lands the
    # TS law's linear target in the glb. FLOAT_COLOR layers are not exported at all.
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


def box(bm, mat_index, x0, x1, y0, y1, z0, z1):
    verts = [bm.verts.new(p) for p in (
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    )]
    for indices in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4),
                    (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([verts[i] for i in indices]).material_index = mat_index


def face(bm, points, material):
    result = bm.faces.new([bm.verts.new(p) for p in points])
    result.material_index = material
    return result


def remove_body_west(bm):
    # Called while the body is the only solid; descending Blender y needs normalization.
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    west = [f for f in bm.faces if f.normal.x < -0.5]
    if len(west) != 1:
        raise RuntimeError('expected exactly one body west face')
    bmesh.ops.delete(bm, geom=west, context='FACES_ONLY')


def finish_mesh(bm, name, col, colours, materials):
    for f in bm.faces:
        rgba = colours.get(f, (1.0, 1.0, 1.0, 1.0))
        for loop in f.loops:
            loop[col] = rgba
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    me.color_attributes.active_color = me.color_attributes['COL']
    me.color_attributes.active_color = me.color_attributes['COL']
    bm.free()
    for material in materials:
        me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return me


def export(path):
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True, export_yup=True,
        export_texcoords=False, export_normals=True, export_tangents=False,
        export_materials='EXPORT', export_image_format='AUTO',
        export_cameras=False, export_lights=False, export_animations=False,
        export_skins=False, export_morph=False, export_extras=False,
        use_selection=False, export_draco_mesh_compression_enable=False,
        will_save_settings=False)


def main():
    out = parse_args()
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_hqmassing = placeholder('hq-massing', (0.5, 0.5, 0.5), 0.9)
    m_dressing = placeholder('dressing', (1.0, 1.0, 1.0), 0.85)
    m_darkpane = placeholder('dark-pane', (0.08, 0.08, 0.08), 0.6)
    m_dimpane = placeholder('dim-pane', (0.08, 0.08, 0.08), 0.6)
    m_brightpane = placeholder('bright-pane', (0.08, 0.08, 0.08), 0.6)
    FACE_X = 110.0
    Z_NORTH, Z_SOUTH = -100.0, -240.0
    TOP = 20.5
    PROUD = 0.15
    BASE = 0.82
    RECESS = 0.55
    BANDS_Y = (0.0, 8.6, 8.85, 18.8, 20.5)
    LOGGIA_Z = (146.2, 193.8)
    ROOF_EAVE_X = (110.3, 133.7)
    ROOF_EAVE_Y = 20.7
    ROOF_RIDGE_X = 122.0
    ROOF_RIDGE_Y = 24.4
    ROOF_HIP_RUN = 11.7
    ROOF_Z = (100.0, 300.0)
    ROOF_TONE = (0.055, 0.065, 0.062, 1.0)
    REVEAL_HEAD = 0.25
    REVEAL_SIDE = 0.18
    REVEAL_PROUD = 0.04
    REVEAL_TONE = (0.04, 0.036, 0.03, 1.0)
    ROOF_TONE_C = tuple(srgb(c) for c in ROOF_TONE)
    REVEAL_TONE_C = tuple(srgb(c) for c in REVEAL_TONE)
    DOOR_CENTRES_Z = (167.7419, 172.2581)
    DOOR_WIDTH = 1.6
    DOOR_Y = (0.6, 4.0)
    ATTIC_MIN = (109.85, 20.5, 146.2)
    ATTIC_MAX = (110.15, 21.8, 193.8)
    COPING_MIN = (109.8, 21.8, 146.2)
    COPING_MAX = (110.2, 22.0, 193.8)
    bm = bmesh.new()
    col = bm.loops.layers.color.new('COL')
    colours = {}
    box(bm, 0, FACE_X, FACE_X + 24, Z_NORTH, Z_SOUTH, 0.0, TOP)
    remove_body_west(bm)
    box(bm, 0, FACE_X - PROUD, FACE_X + 0.3, Z_NORTH, Z_SOUTH, 0.0, 0.6)
    box(bm, 0, FACE_X - PROUD, FACE_X + 0.15, Z_NORTH, Z_SOUTH, 8.85, 9.15)
    for i in range(12):
        centre = -(170.0 + 4.2 * (i - 5.5))
        before = len(bm.faces)
        shaft = bmesh.ops.create_cone(
            bm, cap_ends=True, segments=8, radius1=0.7, radius2=0.7, depth=10.0)
        # The review fix: create_cone's faces inherit material_index 0 (the ochre slot) —
        # the ruling's colonnade read is white shafts before the shaded recess: dressing.
        bm.faces.ensure_lookup_table()
        for fi in range(before, len(bm.faces)):
            bm.faces[fi].material_index = 1
        bmesh.ops.translate(bm, verts=shaft['verts'], vec=(FACE_X, centre, 14.0))
        box(bm, 1, FACE_X - 0.85, FACE_X + 0.85, centre - 0.85, centre + 0.85, 8.5, 9.0)
        box(bm, 1, FACE_X - 0.85, FACE_X + 0.85, centre - 0.85, centre + 0.85, 19.0, 19.4)
    box(bm, 1, FACE_X - PROUD, FACE_X + 0.15, Z_NORTH, Z_SOUTH, 19.4, 19.8)
    box(bm, 1, FACE_X - PROUD, FACE_X + 0.15, Z_NORTH, Z_SOUTH, 19.8, 20.1)
    box(bm, 1, FACE_X - PROUD - 0.15, FACE_X + 0.15, Z_NORTH, Z_SOUTH, 20.1, TOP)
    box(bm, 0, ATTIC_MIN[0], ATTIC_MAX[0], -ATTIC_MIN[2], -ATTIC_MAX[2],
        ATTIC_MIN[1], ATTIC_MAX[1])
    box(bm, 1, COPING_MIN[0], COPING_MAX[0], -COPING_MIN[2], -COPING_MAX[2],
        COPING_MIN[1], COPING_MAX[1])
    # Only closed-box/shaft faces enter this pass; authored open faces are added afterward.
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    open_quads = []
    cuts = (Z_NORTH, -LOGGIA_Z[0], -LOGGIA_Z[1], Z_SOUTH)
    for column in range(3):
        for row in range(4):
            north, south = cuts[column:column + 2]
            low, high = BANDS_Y[row:row + 2]
            factor = (BASE, RECESS, RECESS if column == 1 else 1.0, RECESS)[row]
            f = face(bm, ((FACE_X, north, low), (FACE_X, south, low),
                          (FACE_X, south, high), (FACE_X, north, high)), 0)
            colours[f] = (srgb(factor), srgb(factor), srgb(factor), 1.0)
            open_quads.append(f)
    ROWS = ((1.5, 4.0), (5.0, 8.0), (10.5, 14.0), (15.0, 17.5))
    BAYS = 31
    PITCH = (100.0 - 240.0) / BAYS
    WINDOW_W = 2.2        # HQ_WINDOW_WIDTH_M
    PANE_PROUD = 0.06     # HQ_PANE_PROUD_M
    SURROUND_PROUD = 0.02 # HQ_SURROUND_PROUD_M
    SIDE = 0.3            # HQ_SURROUND.sideM
    SURROUND_W = WINDOW_W + 2 * SIDE
    HQ_LEVELS = 'ddddiiiibdddddddddddddddbbbbbbbbbbbbddddiiiiiiiiiiiiddddddddbbbbiiiiiiiiiiiiddddddddiiiiiiiibbbbiiiiiiiiiiiiddddiiiiiiiibbbb'
    LEVEL_SLOT = {'d': 2, 'i': 3, 'b': 4}
    for bay in range(BAYS):
        centre = Z_NORTH + PITCH * (bay + 0.5)
        for row, (z0, z1) in enumerate(ROWS):
            surround = face(bm, (
                (FACE_X - SURROUND_PROUD, centre - SURROUND_W / 2, z0 - SIDE),
                (FACE_X - SURROUND_PROUD, centre + SURROUND_W / 2, z0 - SIDE),
                (FACE_X - SURROUND_PROUD, centre + SURROUND_W / 2, z1 + SIDE),
                (FACE_X - SURROUND_PROUD, centre - SURROUND_W / 2, z1 + SIDE)), 1)
            open_quads.append(surround)
            reveal = face(bm, (
                (FACE_X - REVEAL_PROUD, centre + WINDOW_W / 2, z0),
                (FACE_X - REVEAL_PROUD, centre - WINDOW_W / 2 - REVEAL_SIDE, z0),
                (FACE_X - REVEAL_PROUD, centre - WINDOW_W / 2 - REVEAL_SIDE,
                 z1 + REVEAL_HEAD),
                (FACE_X - REVEAL_PROUD, centre + WINDOW_W / 2, z1 + REVEAL_HEAD)), 1)
            colours[reveal] = REVEAL_TONE_C
            open_quads.append(reveal)
            pane = face(bm, (
                (FACE_X - PANE_PROUD, centre - WINDOW_W / 2, z0),
                (FACE_X - PANE_PROUD, centre + WINDOW_W / 2, z0),
                (FACE_X - PANE_PROUD, centre + WINDOW_W / 2, z1),
                (FACE_X - PANE_PROUD, centre - WINDOW_W / 2, z1)),
                LEVEL_SLOT[HQ_LEVELS[bay * 4 + row]])
            open_quads.append(pane)
    for door_z in DOOR_CENTRES_Z:
        north, south = -door_z + DOOR_WIDTH / 2, -door_z - DOOR_WIDTH / 2
        low, high = DOOR_Y
        open_quads.append(face(bm, (
            (FACE_X - PANE_PROUD, north, low), (FACE_X - PANE_PROUD, south, low),
            (FACE_X - PANE_PROUD, south, high), (FACE_X - PANE_PROUD, north, high)), 4))
    west, east = ROOF_EAVE_X
    north, south = -ROOF_Z[0], -ROOF_Z[1]
    ridge_north = north - ROOF_HIP_RUN
    eave, ridge, middle = ROOF_EAVE_Y, ROOF_RIDGE_Y, ROOF_RIDGE_X
    roof_west = face(bm, ((west, north, eave), (west, south, eave),
                          (middle, south, ridge), (middle, ridge_north, ridge)), 1)
    roof_east = face(bm, ((east, north, eave), (east, south, eave),
                          (middle, south, ridge), (middle, ridge_north, ridge)), 1)
    roof_north = face(bm, ((west, north, eave), (east, north, eave),
                           (middle, ridge_north, ridge)), 1)
    roof_south = face(bm, ((west, south, eave), (east, south, eave),
                           (middle, south, ridge)), 1)
    for f in (roof_west, roof_east, roof_north, roof_south):
        colours[f] = ROOF_TONE_C
    bm.normal_update()
    for f in open_quads:
        if f.normal.x > 0:
            f.normal_flip()
    for f, axis, sign in ((roof_west, 0, -1), (roof_east, 0, 1),
                          (roof_north, 1, 1), (roof_south, 1, -1)):
        if f.normal[axis] * sign < 0:
            f.normal_flip()
    finish_mesh(bm, 'el:hq-east', col, colours,
                (m_hqmassing, m_dressing, m_darkpane, m_dimpane, m_brightpane))
    JX0, JX1 = FACE_X, FACE_X + 24.0
    JZ0, JZ1 = -240.0, -300.0
    jbm = bmesh.new()
    jcol = jbm.loops.layers.color.new('COL')
    jcolours = {}
    box(jbm, 0, JX0, JX1, JZ0, JZ1, 0.0, TOP)
    remove_body_west(jbm)
    box(jbm, 0, JX0 - 0.15, JX0 + 0.3, JZ0, JZ1, 0.0, 0.6)
    box(jbm, 0, JX0 - 0.3, JX0 + 0.15, JZ0, JZ1, TOP - 0.4, TOP)
    box(jbm, 0, JX0 - 0.15, JX0 + 0.3, JZ0, JZ1, 8.85, 9.15)
    bmesh.ops.recalc_face_normals(jbm, faces=list(jbm.faces))
    junction_open = []
    for row, factor in enumerate((BASE, RECESS, 1.0, RECESS)):
        low, high = BANDS_Y[row:row + 2]
        f = face(jbm, ((JX0, JZ0, low), (JX0, JZ1, low),
                       (JX0, JZ1, high), (JX0, JZ0, high)), 0)
        jcolours[f] = (srgb(factor), srgb(factor), srgb(factor), 1.0)
        junction_open.append(f)
    jbm.normal_update()
    for f in junction_open:
        if f.normal.x > 0:
            f.normal_flip()
    finish_mesh(jbm, 'el:gs-junction', jcol, jcolours, (m_hqmassing,))
    if bpy.context.scene.objects:
        bpy.ops.object.select_all(action='SELECT')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    glb = os.path.join(out, 'square.raw.glb')
    export(glb)
    meshes = [{'name': me.name, 'triangles': sum(len(p.vertices) - 2 for p in me.polygons)}
              for me in sorted(bpy.data.meshes, key=lambda mesh: mesh.name)]
    summary = {'room': 'square', 'seed': SEED, 'meshes': meshes,
               'triangles': sum(mesh['triangles'] for mesh in meshes), 'glb': glb}
    print('ZIMNY_SUMMARY ' + json.dumps(summary, sort_keys=True))


main()
