# Zimny — St George's Hall (the Winter Palace's Great Throne Room) room kit
# (Blender 4.2 LTS, headless). Run by tools/asset.mjs `bpy st-george` (stem =
# room id verbatim); the bake side execs this file with ZIMNY_BAKE=1
# (tools/bpy/bake.py build_room).
#
# Implements DECISION-1 step 2: the hall's Blender translation of the committed
# geometry plan tools/st-george/law.json (schema st-george-law-1, byte-pinned;
# emitted by tools/st-george/emit.mjs). The law carries the review-pass-1
# rulings R1-R8 (the vault's round-2 FINDINGS.md): sourced constants, the exact
# per-edge look-cone visibility certificate, joined pair capitals on one
# support height, the canopy reshaped around the pinned gazes.
#
# THE SCRIPT IS A TRANSLATOR — data only, never a law: it re-derives no
# geometry. Every vertex, normal, material slot, tessellation count and
# lightmap constant is read from law.json and turned into Blender meshes
# (declared.zero: 'no runtime JS; data only').
#
# The lightmap layout adopts the military-gallery ArchChart scheme
# (tools/bpy/military-gallery.py face_patch / _bind / _finish_all,
# tools/bpy/military_gallery_chart.py) made RES-INDEPENDENT: the chart is a
# fixed METRE canvas (law.lighting.lmChart.canvasM — the law's own bisection),
# every face is one patch at its in-plane metre extents (u = the longest loop
# edge, v = normal x u), the min clamp and the pad live in metres
# (minPx*canvasM/shellRes, padPx*canvasM/shellRes — the shell's metre-pad,
# fixed for every resolution), and a point's UV is
#     u = (x_m + s*w_m) / canvasM,  v = 1.0 - (y_m + t*h_m) / canvasM
# for (s, t) in [0, 1]^2 across the patch's content area — the chart's top-down
# y convention (military_gallery_chart.py uv(), v0 = 1 - (y + h)/canvas), so
# the exporter's flip and the runtime sampling agree at ANY bake resolution
# (the 1024 shell and the 2048 final sample one layout).
#
# Writes:  <stage>/st-george.glb (export runs; NOT under ZIMNY_BAKE=1)
#          <stage>/tex/ornament-gilt.png + tex/ornament-parquet.png (the record's
#          step-4 plates, copied verbatim; export runs only)
#          <stage>/lm/cells.json (bake runs only, or ZIMNY_LM_LAYOUT_OUT)
#          one `ZIMNY_SUMMARY <json sorted-keys>` line (export runs only) —
#          tools/asset.mjs extracts it into <stage>/summary.json.
# Bake contract (the bake registration step reads these): one merged mesh per
# material slot, the object AND its material named the slot id verbatim; every
# face carries BOTH uv layers ('uv' mirrors the chart mapping, 'lm' is the
# bake's coordinate space); no layoutHash key anywhere (asset.mjs's
# layout-identity gate stays dormant for this room).
#
# Deterministic: no randomness, no clock reads, no locale-dependent formatting,
# no trig, no ** operator; fixed creation order (slots 0..13, faces in law.json
# order); JSON always sort_keys=True, allow_nan=False. Repeat runs are
# byte-identical (the repo checks sha256 equality between two runs).

import bmesh
import bpy
import json
import math
import os
import shutil
import sys

BAKE = os.environ.get('ZIMNY_BAKE') == '1'
ROOM_ID = 'st-george'
SCHEMA = 'st-george-builder-1'
COLLECTION_NAME = 'StGeorge'
UV_LIGHTMAP = 'lm'          # layer 1: the bake's coordinate space
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
LAW_PATH = os.path.join(SCRIPT_DIR, '..', 'st-george', 'law.json')

# ---- the law: the ONLY data input ---------------------------------------------
# Loud contract failures carry the 'st-george-builder: ' prefix. A missing key,
# a <3-vertex face, an unknown slot index, an unknown tessellation kind or a
# packer overflow must never pass silently.

LAW = None
FRAME = None
BOX = None
SLOTS_ROWS = None
CLASSES = None
LM = None
CAPS = None
LAW_SCHEMA = None
SLOT_IDS = None
SLOT_INDEXES = None
# The borrowed-cells law (the rg-f5 pattern): the law's adopted classes name their host
# class; the builder resolves each adopted face's host face structurally (the nearest
# host plane) and every loop adopts that host face's chart mapping. The adopted faces
# carry NO chart patches of their own in either mode.
ADOPTED_HOSTS = None   # class id -> the host class id (law.lightmap / lightmapHost)
HOST_FACES = None      # host class id -> [(face_id, vertices, normal), ...]
ADOPT_HOST_MAX_M = 4.0  # the chandeliers hang <= 3.05 under the ceiling; the bars sit <= 0.08 off the wall


def refuse(message):
    raise RuntimeError('st-george-builder: %s' % message)


def _key(container, key, where):
    if not isinstance(container, dict) or key not in container:
        refuse('law %s missing key %r' % (where, key))
    return container[key]


def load_law():
    """Read + validate the committed plan; populate the module's law globals."""
    global LAW, FRAME, BOX, SLOTS_ROWS, CLASSES, LM, CAPS, LAW_SCHEMA, SLOT_IDS, SLOT_INDEXES
    global ADOPTED_HOSTS, HOST_FACES, ADOPT_FRAMES
    if not os.path.exists(LAW_PATH):
        refuse('the geometry plan is missing at %s' % LAW_PATH)
    with open(LAW_PATH, encoding='utf-8') as handle:
        LAW = json.load(handle)
    FRAME = _key(LAW, 'frame', 'law')
    BOX = _key(LAW, 'box', 'law')
    SLOTS_ROWS = _key(LAW, 'materialSlots', 'law')
    CLASSES = _key(LAW, 'classes', 'law')
    LM = _key(_key(LAW, 'lighting', 'law'), 'lmChart', 'law.lighting')
    CAPS = _key(LAW, 'caps', 'law')
    LAW_SCHEMA = _key(LAW, 'schema', 'law')
    for name in ('X0', 'AXIS_Z', 'FLOOR_Y', 'CEILING_Y', 'bounds'):
        _key(FRAME, name, 'law.frame')
    for name in ('min', 'max'):
        _key(FRAME['bounds'], name, 'law.frame.bounds')
    for name in ('min', 'max'):
        _key(BOX, name, 'law.box')
    for name in ('canvasM', 'padPx', 'minPx', 'occupancy', 'patchCount', 'totalPatchArea',
                 'shellRes', 'finalRes', 'densityShellPxPerM', 'densityFinalPxPerM'):
        _key(LM, name, 'law.lighting.lmChart')
    # The slots run 0..N-1 in row order; the slot index IS the draw order.
    SLOT_IDS = []
    for index, row in enumerate(SLOTS_ROWS):
        if _key(row, 'slot', 'law.materialSlots[%d]' % index) != index:
            refuse('material slot %r out of order at row %d (slots must run 0..N-1)'
                   % (row.get('slot'), index))
        SLOT_IDS.append(_key(row, 'id', 'law.materialSlots[%d]' % index))
    SLOT_INDEXES = frozenset(range(len(SLOT_IDS)))
    # The borrowed-cells law: the adopted classes name their host class; the host faces
    # are the host class's own faces (they carry chart patches of their own).
    ADOPTED_HOSTS = {}
    for group in CLASSES:
        mode = group.get('lightmap')
        if mode is None:
            continue
        if mode != 'adopted':
            refuse('law class %s carries unknown lightmap mode %r'
                   % (group.get('id', '?'), mode))
        ADOPTED_HOSTS[_key(group, 'id', 'law class')] = \
            _key(group, 'lightmapHost', 'law class %s lightmap' % group.get('id', '?'))
    HOST_FACES = {host: [] for host in ADOPTED_HOSTS.values()}
    for group in CLASSES:
        if group.get('id') not in HOST_FACES:
            continue
        for instance in group['instances']:
            for face in _key(instance, 'faces', 'instance of class %s' % group['id']):
                HOST_FACES[group['id']].append((
                    _key(face, 'id', 'face'),
                    _key(face, 'vertices', 'face %s' % face.get('id', '?')),
                    _key(face, 'normal', 'face %s' % face.get('id', '?')),
                ))
        if not HOST_FACES[group['id']]:
            refuse('adopted host class %s carries no faces' % group['id'])
    # The host faces' patch frames (the law's own patchExtents rule — bit-parity):
    # the plane (normal, p0) for the feet and the (u, v) metre frame for the mapping.
    ADOPT_FRAMES = {}
    for faces in HOST_FACES.values():
        for face_id, vertices, normal in faces:
            u_vec, v_vec, dus, dvs = patch_frame(vertices, normal)
            ADOPT_FRAMES[face_id] = {
                'normal': normal,
                'p0': vertices[0],
                'u': u_vec,
                'v': v_vec,
                'du_min': min(dus),
                'dv_min': min(dvs),
                'w_m': max(dus) - min(dus),
                'h_m': max(dvs) - min(dvs),
            }


# ---- the metre lightmap chart (the military-gallery ArchChart, res-independent)
# Every face binds to its OWN patch (the D-10 per-face law). The packer is the
# guillotine first-fit over patches sorted (-island height, -island width,
# name) — the same order rule as military_gallery_chart.py — run in METRE
# space against the law's own bisected canvas. The min clamp and the pad are
# the shell's METRE constants: a patch smaller than minPatchM gets a
# minPatchM-clamped island (>= 8 px at the 1024 shell, >= 16 px at the 2048
# final), and the packed rects never move between resolutions, so the UVs
# below are identical at both. Overflow is a loud failure: the law bisected
# the canvas with the same pad/min maths, so a failure means the maths drifted.

class Patch:
    __slots__ = ('name', 'w_m', 'h_m', 'island_w', 'island_h', 'canvas', 'x', 'y')

    def __init__(self, name, w_m, h_m, min_m, canvas_m):
        self.name = name
        self.w_m = float(w_m)
        self.h_m = float(h_m)
        self.island_w = max(self.w_m, min_m)
        self.island_h = max(self.h_m, min_m)
        self.canvas = float(canvas_m)
        self.x = None
        self.y = None

    def uv(self, s_m, t_m):
        """Metres inside the patch's content area -> chart UV (u right, v up; the
        chart's y runs top-down). (s, t) in [0, 1] across the content, scaled by
        the content's own metres: u = (x_m + s*w_m)/canvasM."""
        if self.x is None:
            refuse('patch %s read before pack()' % self.name)
        fs = 0.0 if self.w_m <= 0.0 else min(max(s_m / self.w_m, 0.0), 1.0)
        ft = 0.0 if self.h_m <= 0.0 else min(max(t_m / self.h_m, 0.0), 1.0)
        return ((self.x + fs * self.w_m) / self.canvas,
                1.0 - (self.y + ft * self.h_m) / self.canvas)


class MetreChart:
    """Patches add in law order, pack once (guillotine first-fit), then every
    bound loop's (s, t) metres resolve to chart UVs through patch.uv()."""

    def __init__(self, lm):
        self.canvas_m = float(lm['canvasM'])
        self.pad_px = int(lm['padPx'])
        self.min_px = int(lm['minPx'])
        self.shell_res = int(lm['shellRes'])
        self.occupancy = float(lm['occupancy'])
        # The law's own metre maths (lmChartPlan's expression order): the pad and
        # the min clamp are pixel constants; in metres they scale with canvas/res,
        # the SHELL resolution carrying the larger metre-pads.
        self.pad_m = (self.pad_px * self.canvas_m) / self.shell_res
        self.min_m = (self.min_px * self.canvas_m) / self.shell_res
        self.patches = []
        self._names = set()
        self._by_name = {}
        self.packed = False

    def add(self, name, w_m, h_m):
        if self.packed:
            refuse('MetreChart.add() after pack()')
        if name in self._names:
            refuse('duplicate lightmap patch %s' % name)
        self._names.add(name)
        patch = Patch(name, w_m, h_m, self.min_m, self.canvas_m)
        self.patches.append(patch)
        self._by_name[name] = patch
        return patch

    def patch(self, name):
        """The patch an adopted face borrows, by its host face's id."""
        if name not in self._by_name:
            refuse('lightmap chart carries no patch %s' % name)
        return self._by_name[name]

    def pack(self):
        pad, canvas = self.pad_m, self.canvas_m
        # The law's bisection bound (lmChartPlan placedDemand): the placed demand
        # (islands + the pad on every side) fits the occupancy share of the
        # canvas. Summed in law order — the same float sum the bisection ran;
        # the 1e-9 slack only absorbs an ulp-order drift (the packer below is
        # the hard gate).
        demand = 0.0
        for patch in self.patches:
            demand += (patch.island_w + 2.0 * pad) * (patch.island_h + 2.0 * pad)
        bound = self.occupancy * canvas * canvas
        if demand > bound * (1.0 + 1e-9):
            refuse('lightmap demand %.3f m2 exceeds the law occupancy %.2f of the '
                   '%.6f m canvas (%.3f m2) — the bisected maths drifted'
                   % (demand, self.occupancy, canvas, bound))
        order = sorted(self.patches, key=lambda p: (-p.island_h, -p.island_w, p.name))
        free = [{'x': pad, 'y': pad, 'w': canvas - 2.0 * pad, 'h': canvas - 2.0 * pad}]
        for index, patch in enumerate(order):
            placed = False
            for fi, rect in enumerate(free):
                if patch.island_w + 2.0 * pad > rect['w'] or \
                        patch.island_h + 2.0 * pad > rect['h']:
                    continue
                patch.x = rect['x'] + pad
                patch.y = rect['y'] + pad
                # Split rule (military_gallery_chart.py): the RIGHT strip sits
                # beside the slot at the SLOT's height; the BOTTOM strip runs the
                # rect's FULL width under it — a full-width slab (the walls, the
                # floor) always finds its band.
                slot_w = patch.island_w + 2.0 * pad
                slot_h = patch.island_h + 2.0 * pad
                right = {'x': rect['x'] + slot_w, 'y': rect['y'],
                         'w': rect['w'] - slot_w, 'h': slot_h}
                bottom = {'x': rect['x'], 'y': rect['y'] + slot_h,
                          'w': rect['w'], 'h': rect['h'] - slot_h}
                free[fi:fi + 1] = [r for r in (right, bottom)
                                   if r['w'] > 0 and r['h'] > 0]
                placed = True
                break
            if placed:
                continue
            refuse('lightmap chart overflow at %s (%.3f x %.3f m): packed %d of %d '
                   'patches, %.3f m2 demanded of a %.6f m canvas'
                   % (patch.name, patch.island_w, patch.island_h, index,
                      len(order), demand, canvas))
        self.packed = True


# ---- the coordinate rotation ----------------------------------------------------
# Authored coordinates are glTF world axes: +X east, +Y up, +Z south (the law's
# bounds [91, 9.5, 5]..[139, 20.5, 24]; the floor at y=10, the ceiling at y=20).
# Blender coordinates are (x, -z, y): a proper rotation, winding preserved —
# every face keeps its law-ordered loop and its inward normal.

def to_b(p):
    """World/glTF (X, Y-up, Z) -> Blender (x, -Z, Y)."""
    return (p[0], -p[2], p[1])


# ---- the law's projection arithmetic (bit-parity with law.mjs) ------------------
# The patch rect per face: u = the longest loop edge (first-max on ties),
# v = normal x u; w/h from the vertex projections — the law's own patchExtents
# and the military-gallery face_patch rule. The law's committed normal,
# vertices and tessellation counts are data; nothing is re-derived.

def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def patch_frame(vertices, normal):
    """The law's patch frame (bit-parity with law.mjs patchExtents): u = the longest
    loop edge (first-max on ties), v = normal x u. Returns (u, v, dus, dvs)."""
    u = _sub(vertices[1], vertices[0])
    longest = 0.0
    for i in range(len(vertices)):
        edge = _sub(vertices[(i + 1) % len(vertices)], vertices[i])
        length = math.sqrt(_dot(edge, edge))
        if length > longest:
            longest = length
            u = (edge[0] / length, edge[1] / length, edge[2] / length)
    v = _cross(normal, u)
    dus = [_dot(p, u) for p in vertices]
    dvs = [_dot(p, v) for p in vertices]
    return u, v, dus, dvs


def patch_projections(vertices, normal):
    """(dus, dvs): the per-vertex projections on the face's in-plane metre frame."""
    _u, _v, dus, dvs = patch_frame(vertices, normal)
    return dus, dvs


# ---- materials (DECISION-1 steps 2 and 4) -----------------------------------------
# One material per slot, named the slot id VERBATIM (the bake registration
# matches these names). Plain Principled BSDF; fixed base colours and
# roughness/metallic constants. The record's step-4 line wires the two
# ornament slots to the rastered plates as base-colour textures (jordan.py's
# plafond/neva pattern): the plate PNG lands in the stage's tex/ for the gltf
# step, and the MIRROR sampler exports glTF MIRRORED_REPEAT.
#
# THE MIRROR LAW (the record: the drawing is ONE QUADRANT mirrored): the SVG
# draws one quadrant of the 45.04 x 10.20 m ornament field; the plate faces'
# albedo UV layer ('uv') maps the face's own metres to [0, 2] on both axes and
# the ornament textures carry the MIRRORED_REPEAT sampler, so the drawing
# mirrors 2x2 over the field. The 'lm' layer keeps the chart mapping untouched.
# The plates are plain sRGB albedo — NO mean-linear normalization (unlike the
# plafond's bake plate, jordan.py::_plafond_art_pixels; the bounce pin does not
# apply to a step-4 albedo plate).

import shutil

MATERIAL_ROWS = (
    # slot id, base colour (linear), roughness, metallic, emission, strength
    ('wall-marble', (0.820, 0.780, 0.700), 0.40, 0.0, None, 0.0),
    ('column-marble', (0.850, 0.860, 0.870), 0.30, 0.0, None, 0.0),
    ('capital-gilt', (0.900, 0.690, 0.300), 0.40, 0.60, None, 0.0),
    ('window-light', (0.880, 0.830, 0.700), 0.20, 0.0, (0.880, 0.830, 0.700), 1.0),
    ('balcony-stone', (0.600, 0.590, 0.560), 0.60, 0.0, None, 0.0),
    ('balcony-gilt', (0.800, 0.600, 0.260), 0.50, 0.50, None, 0.0),
    ('parquet', (0.300, 0.190, 0.100), 0.60, 0.0, None, 0.0),
    ('ceiling', (0.800, 0.800, 0.780), 0.50, 0.0, None, 0.0),
    # the bake's albedo. The display balance lives in tools/gltf/st-george.mjs balanceOverhead(); do not cool this row.
    ('ornament-gilt', (0.550, 0.410, 0.150), 0.45, 0.15, None, 0.0),
    ('ornament-parquet', (0.300, 0.190, 0.100), 0.60, 0.0, None, 0.0),
    ('throne-stone', (0.620, 0.610, 0.580), 0.60, 0.0, None, 0.0),
    ('throne-cloth', (0.480, 0.070, 0.090), 0.90, 0.0, None, 0.0),
    ('throne-gilt', (0.950, 0.740, 0.320), 0.30, 0.65, None, 0.0),
    ('relief', (0.800, 0.790, 0.760), 0.50, 0.0, None, 0.0),
    # [S2+S3 commit] the three appended rows mirror law.materialSlots 14-16 (the flame row
    # carries authored emission, strength 1.0 - bake.py's ABSOLUTE table replaces it per state).
    ('eagle-plate', (0.600, 0.150, 0.120), 0.45, 0.30, None, 0.0),
    ('chandelier-gilt', (0.900, 0.700, 0.320), 0.35, 0.70, None, 0.0),
    ('chandelier-flame', (0.950, 0.900, 0.780), 0.50, 0.0, (1.000, 0.760, 0.420), 1.0),
)

# 129 — the floor's varnish (AL-SG row pending the sitting). Route B (C0/T2: these rows feed the
# bake's Principled BSDF, so a glossier row would re-tint the bake's bounce, unasked): the rows KEEP
# the bake's 0.60, and the display's 0.22 varnish lives in tools/gltf/st-george.mjs varnishFloor(),
# beside balanceOverhead() (the ceiling row's idiom). The stored LM was baked with these rows at 0.60
# and is not re-baked. The colour stays the bake's input — no edit without a re-bake (the 126 law).
# One varnish: both rows agree.
FLOOR_VARNISH_ROUGHNESS = 0.60 # the bake's value; the display's 0.22 is the exporter's varnishFloor()
floor_rows = [r for r in MATERIAL_ROWS if r[0] in ('parquet', 'ornament-parquet')]
assert len(floor_rows) == 2, 'floor rows: expected parquet + ornament-parquet'
assert all(r[2] == FLOOR_VARNISH_ROUGHNESS and r[3] == 0.0 for r in floor_rows), 'the floor is one varnish, metallic 0'
assert all(tuple(r[1]) == (0.300, 0.190, 0.100) for r in floor_rows), 'the floor colour is the bake input — no edit without a re-bake'


# The record's step-4 plates: the ornament slots reference the rastered plates
# (tools/bpy/plate-raster.mjs <palette> → tools/bpy/st-george-ornament-<palette>.png,
# copied verbatim into <stage>/tex/ as tex/<slot>.png for tools/gltf/st-george.mjs's
# stageTextures/encodeTextures). Missing plate = a loud refusal, never a silent colour
# slot: the plates ARE the step-4 look.
ORNAMENT_PLATES = {
    'ornament-gilt': 'gilt',
    'ornament-parquet': 'parquet',
}
PLATE_SPAN = 2.0    # the albedo UV spans [0, 2] on both axes (the mirror law)
# [S1 commit] the picture plates — ONE full drawing per face, NOT the mirror law: the albedo UV maps the face's own
# metres to [0, 1] once (s with +z = the viewer's right looking east, t with +y; the glTF v-flip as the ornament path),
# the sampler exports CLAMP_TO_EDGE (33071) on both axes. PNGs from the rasterizer's picture mode:
# node tools/bpy/plate-raster.mjs picture tools/bpy/st-george-eagle.svg tools/bpy/st-george-eagle.png 2048 1024
# node tools/bpy/plate-raster.mjs picture tools/bpy/st-george-relief.svg tools/bpy/st-george-relief.png 2048 1024
# Copied verbatim into <stage>/tex/<slot>.png like the ornament plates. Missing PNG = the ornament rule's loud refusal.
# the sg-greatness bump: the shipped raster's own dimensions, per plate (the missing-PNG
# recovery must reproduce the selected raster, not a guess from the drawing's aspect)
PICTURE_SIZES = {
    'st-george-eagle.png': (2048, 1024),
    'st-george-relief.png': (2048, 1024),
}
PICTURE_PLATES = {
    'eagle-plate': 'st-george-eagle.png',
    'relief': 'st-george-relief.png',
}
PICTURE_SPAN = 1.0  # the face's metres -> [0, 1] once
PICTURE_WRAP = 33071  # glTF CLAMP_TO_EDGE (the ornament plates keep MIRRORED_REPEAT)
PLATE_SLOTS = frozenset(ORNAMENT_PLATES) | frozenset(PICTURE_PLATES)


def _plate_image(slot):
    """The rastered plate, loaded sRGB and stored-sRGB byte-faithful (no Blender
    reprocessing): the glTF exporter embeds the PNG bytes verbatim. Ornament slots
    read the mirrored ornament drawing; picture slots read their own full drawing."""
    if slot in ORNAMENT_PLATES:
        src = os.path.join(SCRIPT_DIR, 'st-george-ornament-%s.png' % ORNAMENT_PLATES[slot])
        hint = 'node tools/bpy/plate-raster.mjs %s' % ORNAMENT_PLATES[slot]
    else:
        src = os.path.join(SCRIPT_DIR, PICTURE_PLATES[slot])
        svg_name = PICTURE_PLATES[slot].replace('.png', '.svg')
        w, h = PICTURE_SIZES[PICTURE_PLATES[slot]]
        hint = ('node tools/bpy/plate-raster.mjs picture tools/bpy/%s tools/bpy/%s %d %d'
                ' (the shipped raster\'s own dimensions)' % (svg_name, PICTURE_PLATES[slot], w, h))
    if not os.path.exists(src):
        refuse('the ornament plate is missing at %s — run %s' % (src, hint))
    img = bpy.data.images.load(src, check_existing=False)
    img.name = slot
    img.colorspace_settings.name = 'sRGB'
    return img


def _wire_plate(mat, image, wrap='MIRROR'):
    """The jordan.py plafond pattern (ShaderNodeTexImage -> Base Color over the 'uv'
    layer) with the record's mirror law in the sampler: Blender 4.2's MIRROR extension
    exports glTF MIRRORED_REPEAT (33648) on both axes; picture plates take EXTEND
    (Blender's enum name; it exports glTF CLAMP_TO_EDGE, 33071)."""
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Linear'
    tex.extension = wrap
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'uv'
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])


def make_materials():
    made = {}
    for slot, row in enumerate(MATERIAL_ROWS):
        name, rgb, roughness, metallic, emission, strength = row
        if name != SLOT_IDS[slot]:
            refuse('material row %d is %s, the law names slot %s'
                   % (slot, name, SLOT_IDS[slot]))
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if emission is not None:
            # The window-light panes: emission strength EXACTLY 1.0 — the exporter
            # then omits the strength extension (the jordan precedent).
            bsdf.inputs['Emission Color'].default_value = \
                (emission[0], emission[1], emission[2], 1.0)
            bsdf.inputs['Emission Strength'].default_value = strength
        if name in PLATE_SLOTS:
            _wire_plate(mat, _plate_image(name),
                        wrap='MIRROR' if name in ORNAMENT_PLATES else 'EXTEND')
        made[name] = mat
    return made


# ---- the build (the military-gallery deferred-UV pattern) ------------------------
# One merged mesh per material slot (slot = draw; 14 meshes <= the law cap of
# 24), created in fixed slot order, faces in law.json order. Every face's
# polygons are the law's own tessellation: a bilinear-grid quad subdivides
# into a u x v grid of quads (two triangles each; the (a, b) sweep keeps the
# source loop's orientation), a polygon caps by a first-vertex fan. Each
# polygon's per-loop (s, t) metres bind to the face's patch; the loops resolve
# AFTER the pack (both uv layers: 'uv' mirrors the chart mapping, 'lm' is the
# bake's coordinate space), then flat shading + triangulation + commit.

PENDING = {}        # id(bm) -> [(poly, patch, sts, plate_sts, adopt), ...]
FINISH_QUEUE = []   # (obj, bm)
ACCOUNT = {}        # mesh name -> the per-slot build counts
CHART = None        # the MetreChart, created in main()
ADOPT_FRAMES = {}   # host face id -> the host plane + patch frame (built in load_law)


def _new_part(collection, name):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj, bmesh.new()


def _layers(bm):
    return bm.loops.layers.uv.new('uv'), bm.loops.layers.uv.new(UV_LIGHTMAP)


def _bind(bm, poly, patch, sts, plate_sts=None, adopt=None):
    """Record a polygon's (s, t) metres per loop against its chart patch — plus the
    plate-face albedo UVs when the polygon rides an ornament plate slot (the mirror
    law; None keeps 'uv' on the chart mapping). An ADOPTED polygon (the rg-f5
    borrowed-cells law) carries no chart patch of its own: adopt = (host face id,
    the per-loop feet on the host plane) and every loop resolves through the host's
    own mapping."""
    PENDING.setdefault(id(bm), []).append(
        (poly, patch, None if sts is None else tuple(sts),
         None if plate_sts is None else tuple(plate_sts), adopt))
    return poly


def _plate_uv(st, w_m, h_m, span=PLATE_SPAN):
    """One (s, t) metre pair -> the plate's albedo UV: the face's own metres scaled to
    [0, span] on both axes. The mirrored tiling is invariant under the projection
    frame's direction, so no axis orientation is special-cased; picture plates span
    [0, 1] once (PICTURE_SPAN)."""
    s_m, t_m = st
    u = 0.0 if w_m <= 0.0 else (s_m / w_m) * span
    v = 0.0 if h_m <= 0.0 else (t_m / h_m) * span
    return (u, v)


# ---- the borrowed-cells law (rg-f5: adopted TEXCOORD_1) ---------------------------
# The adopted classes' faces draw in their own slots but carry NO chart patches: every
# loop adopts its host face's chart mapping. The host face is picked structurally —
# the host-class face whose plane is nearest the adopted face's centroid — and each
# loop's foot (its projection on the host plane) maps through the host patch's own
# metre frame, clamped 1 texel inside the host's mapped bbox (the gutter law).

def _centroid(points):
    """The arithmetic mean — the adopted face's centroid (the host pick's probe)."""
    return tuple(sum(p[k] for p in points) / len(points) for k in range(3))


def _pick_host(centroid, host_class):
    """The adopted face's host face id: the nearest host-class plane (ties keep law
    order). The chandeliers' faces land on the ceiling quad (<= 3.05 m under it), the
    glazing bars on their pane-side wall (<= 0.08 m off it); anything farther refuses
    loud — a drifted host law must never adopt silently.
    AL-SG-7 (the balustrade fix): the nearest PLANE is not enough when the host
    class carries faces of several orientations — the posts sit 0.07 m off the
    base rail's vertical SOUTH face, whose 47x0.1 frame cannot contain their
    projection, and the gutter clamp collapsed every post face to the patch edge
    (564 point-collapsed UV1 triangles at the stage gate). The pick therefore
    prefers, among the host faces within the distance bound, the face whose patch
    frame CONTAINS the centroid's projection (the rail top / handrail bottom
    directly above and below the post — the design's own rule); the nearest face
    remains the fallback, and the distance bound still refuses loud."""
    best = None
    best_contained = None
    for face_id, _vertices, _normal in HOST_FACES[host_class]:
        frame = ADOPT_FRAMES[face_id]
        distance = abs(_dot(_sub(centroid, frame['p0']), frame['normal']))
        if best is None or distance < best[0]:
            best = (distance, face_id)
        feet = _adopt_feet((centroid,), face_id)[0]
        du_contained = frame['du_min'] - 1e-9 <= feet[0] <= frame['du_min'] + frame['w_m'] + 1e-9
        dv_contained = frame['dv_min'] - 1e-9 <= feet[1] <= frame['dv_min'] + frame['h_m'] + 1e-9
        if du_contained and dv_contained:
            if best_contained is None or distance < best_contained[0]:
                best_contained = (distance, face_id)
    if best_contained is not None and best_contained[0] <= ADOPT_HOST_MAX_M:
        return best_contained[1]
    if best is None or best[0] > ADOPT_HOST_MAX_M:
        refuse('the adopted face at (%.3f, %.3f, %.3f) has no %s host within %.2f m'
               % (centroid[0], centroid[1], centroid[2], host_class, ADOPT_HOST_MAX_M))
    return best[1]


def _adopt_feet(points, host_face_id):
    """The points' feet on the host face's plane, in the host patch's (u, v) frame."""
    frame = ADOPT_FRAMES[host_face_id]
    feet = []
    for point in points:
        offset = _sub(point, frame['p0'])
        along = _dot(offset, frame['normal'])
        hit = (point[0] - frame['normal'][0] * along,
               point[1] - frame['normal'][1] * along,
               point[2] - frame['normal'][2] * along)
        feet.append((_dot(hit, frame['u']), _dot(hit, frame['v'])))
    return feet


def _adopt_uv(host_face_id, du, dv):
    """One adopted loop's lm UV: the foot's frame metres -> the host patch's chart UV,
    clamped 1 texel inside the host's mapped bbox (the gutter law). The texel is the
    chart's shell pixel (LM_RES sits after main() by the builder's own law)."""
    frame = ADOPT_FRAMES[host_face_id]
    patch = CHART.patch(host_face_id)
    value = patch.uv(du - frame['du_min'], dv - frame['dv_min'])
    texel = 1.0 / CHART.shell_res
    u0, u1 = patch.x / CHART.canvas_m, (patch.x + frame['w_m']) / CHART.canvas_m
    v0 = 1.0 - (patch.y + frame['h_m']) / CHART.canvas_m
    v1 = 1.0 - patch.y / CHART.canvas_m
    # The gutter law: 1 texel inside the host's mapped bbox. AL-SG-7 fix: a face
    # whose mapped extent is thinner than TWO texels (the balustrade's 0.1417 m
    # rails at the 148.6 m canvas = 0.95 texels) cannot hold a 1-texel margin
    # from both ends — the bounds invert and every loop collapses to one edge
    # (the 564-collapsed stage-gate refusal). patch.uv() already clamps its own
    # (s, t) into the content area, so the values are inside [u0, u1] x [v0, v1]
    # by construction: when either extent is sub-2-texel, clamp to the bare bbox
    # (the island's own padding absorbs the bleed) and keep the 1-texel gutter
    # for every face that can hold it.
    if (u1 - u0) >= 2 * texel and (v1 - v0) >= 2 * texel:
        return (min(max(value[0], u0 + texel), u1 - texel),
                min(max(value[1], v0 + texel), v1 - texel))
    return (min(max(value[0], u0), u1),
            min(max(value[1], v0), v1))


def _finish(obj, bm):
    FINISH_QUEUE.append((obj, bm))
    return obj


def _finish_all():
    """Resolve every pending 'lm' loop from the packed chart (or through its host's
    mapping for the adopted polygons), then triangulate + commit."""
    for obj, bm in FINISH_QUEUE:
        uv = bm.loops.layers.uv.get('uv')
        lm = bm.loops.layers.uv.get(UV_LIGHTMAP)
        bound = PENDING.get(id(bm), ())
        if len(bound) != len(bm.faces):
            refuse('%s: %d of %d polygons carry no lightmap patch'
                   % (obj.name, len(bm.faces) - len(bound), len(bm.faces)))
        for poly, patch, sts, plate_sts, adopt in bound:
            if adopt is not None:
                host_face_id, feet = adopt
                if len(feet) != len(poly.loops):
                    refuse('%s: %d host feet for a %d-loop polygon adopting %s'
                           % (obj.name, len(feet), len(poly.loops), host_face_id))
                for loop, (du, dv) in zip(poly.loops, feet):
                    value = _adopt_uv(host_face_id, du, dv)
                    if BAKE:
                        # The bake never inks the borrowed loops: the collapse (the
                        # 1812 frame-backface precedent) parks the UV outside the
                        # image, so the host cell keeps its receiver's own bake result
                        # while the borrowed geometry stays in the scene as an
                        # occluder/emitter (the ray tree sees it either way).
                        loop[lm].uv = (-1.0, -1.0)
                    else:
                        loop[lm].uv = value
                    # Both layers ride the host mapping: the albedo is inert (flat
                    # colours; no plate is wired on the borrowed slots).
                    loop[uv].uv = value
                continue
            if len(sts) != len(poly.loops):
                refuse('%s: %d (s, t) pairs for a %d-loop polygon on %s'
                       % (obj.name, len(sts), len(poly.loops), patch.name))
            if plate_sts is not None and len(plate_sts) != len(poly.loops):
                refuse('%s: %d plate UVs for a %d-loop polygon on %s'
                       % (obj.name, len(plate_sts), len(poly.loops), patch.name))
            for i, (loop, (s_m, t_m)) in enumerate(zip(poly.loops, sts)):
                value = patch.uv(s_m, t_m)
                loop[lm].uv = value
                # The mirror law: a plate face's albedo UV carries the [0, 2] mapping;
                # every other face (and the lm layer always) keeps the chart mapping.
                loop[uv].uv = plate_sts[i] if plate_sts is not None else value
        for poly in bm.faces:
            poly.smooth = False       # flat shading; the faces are planar
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        built = len(bm.faces)
        expected = ACCOUNT[obj.name]['expected']
        if built != expected:
            refuse('mesh %s built %d triangles, the law carries %d'
                   % (obj.name, built, expected))
        ACCOUNT[obj.name]['built'] = built
        bm.to_mesh(obj.data)
        bm.free()
    FINISH_QUEUE.clear()
    PENDING.clear()


def _bilinear3(corners, a, b):
    """The law's bilinear grid: (a, b) in [0, 1]^2 sweep the corners p0..p3 in loop order."""
    ab = 1.0 - a
    bb = 1.0 - b
    return tuple(ab * bb * corners[0][k] + a * bb * corners[1][k]
                 + a * b * corners[2][k] + ab * b * corners[3][k] for k in range(3))


def _bilinear2(corners, a, b):
    ab = 1.0 - a
    bb = 1.0 - b
    return (ab * bb * corners[0][0] + a * bb * corners[1][0]
            + a * b * corners[2][0] + ab * b * corners[3][0],
            ab * bb * corners[0][1] + a * bb * corners[1][1]
            + a * b * corners[2][1] + ab * b * corners[3][1])


def build_face(bm, face, account, build_geometry, adopt_host=None):
    """One law face -> its chart patch (unless the face's class adopts a host face's
    cells — the rg-f5 borrowed-cells law, no patch of its own) and, when the face is
    built, its polygons bound to that patch (the D-10 per-face law). The allocation
    runs for EVERY face in BOTH modes so the exported glb's lm UVs address the same
    chart the bake lays out; DEC-005 keeps bake-only faces out of the glb (they exist
    only in the bake scene)."""
    face_id = _key(face, 'id', 'face')
    vertices = _key(face, 'vertices', 'face %s' % face_id)
    if len(vertices) < 3:
        refuse('law face %s carries %d vertices' % (face_id, len(vertices)))
    for p in vertices:
        if len(p) != 3 or not (math.isfinite(p[0]) and math.isfinite(p[1])
                               and math.isfinite(p[2])):
            refuse('law face %s carries a non-finite vertex' % face_id)
    normal = _key(face, 'normal', 'face %s' % face_id)
    slot = _key(face, 'materialSlot', 'face %s' % face_id)
    if slot not in SLOT_INDEXES:
        refuse('law face %s names unknown slot index %r' % (face_id, slot))
    visibility = _key(face, 'visibility', 'face %s' % face_id)
    if visibility not in ('exported', 'bake-only'):
        refuse('law face %s carries unknown visibility %r' % (face_id, visibility))
    tess = _key(face, 'tessellation', 'face %s' % face_id)
    kind = _key(tess, 'kind', 'face %s tessellation' % face_id)
    adopted = adopt_host is not None
    host_face_id = None
    patch = None
    sts = None
    if adopted:
        host_face_id = _pick_host(_centroid(vertices), adopt_host)
    else:
        dus, dvs = patch_projections(vertices, normal)
        du_min, dv_min = min(dus), min(dvs)
        w_m = max(dus) - du_min
        h_m = max(dvs) - dv_min
        patch = CHART.add(face_id, w_m, h_m)
    if not build_geometry:
        return
    plate = SLOT_IDS[slot] in PLATE_SLOTS
    span = PICTURE_SPAN if SLOT_IDS[slot] in PICTURE_PLATES else PLATE_SPAN
    if kind == 'bilinear-grid':
        if len(vertices) != 4:
            refuse('law face %s is a %d-vertex bilinear-grid (a grid needs four corners)'
                   % (face_id, len(vertices)))
        u_count = _key(tess, 'u', 'face %s tessellation' % face_id)
        v_count = _key(tess, 'v', 'face %s tessellation' % face_id)
        if not isinstance(u_count, int) or not isinstance(v_count, int) \
                or u_count < 1 or v_count < 1:
            refuse('law face %s carries grid counts %r x %r' % (face_id, u_count, v_count))
        built = 2 * u_count * v_count
        grid3 = [[_bilinear3(vertices, i / u_count, j / v_count)
                  for j in range(v_count + 1)] for i in range(u_count + 1)]
        gridst = None
        gridplate = None
        if not adopted:
            sts = [(du - du_min, dv - dv_min) for du, dv in zip(dus, dvs)]
            gridst = [[_bilinear2(sts, i / u_count, j / v_count)
                       for j in range(v_count + 1)] for i in range(u_count + 1)]
            gridplate = [[_plate_uv(st, w_m, h_m, span) for st in row]
                         for row in gridst] if plate else None
        bverts = [[bm.verts.new(to_b(p)) for p in row] for row in grid3]
        first = None
        for i in range(u_count):
            for j in range(v_count):
                poly = bm.faces.new((bverts[i][j], bverts[i + 1][j],
                                     bverts[i + 1][j + 1], bverts[i][j + 1]))
                if adopted:
                    _bind(bm, poly, None, None,
                          adopt=(host_face_id, _adopt_feet((grid3[i][j], grid3[i + 1][j],
                                                            grid3[i + 1][j + 1],
                                                            grid3[i][j + 1]),
                                                           host_face_id)))
                else:
                    _bind(bm, poly, patch, (gridst[i][j], gridst[i + 1][j],
                                            gridst[i + 1][j + 1], gridst[i][j + 1]),
                          None if gridplate is None else
                          (gridplate[i][j], gridplate[i + 1][j],
                           gridplate[i + 1][j + 1], gridplate[i][j + 1]))
                if first is None:
                    first = poly
        account['quads'] += u_count * v_count
    elif kind == 'first-vertex-fan':
        built = len(vertices) - 2
        bverts = [bm.verts.new(to_b(p)) for p in vertices]
        if not adopted:
            sts = [(du - du_min, dv - dv_min) for du, dv in zip(dus, dvs)]
        first = None
        for k in range(1, len(vertices) - 1):
            poly = bm.faces.new((bverts[0], bverts[k], bverts[k + 1]))
            if adopted:
                _bind(bm, poly, None, None,
                      adopt=(host_face_id, _adopt_feet((vertices[0], vertices[k],
                                                        vertices[k + 1]),
                                                       host_face_id)))
            else:
                _bind(bm, poly, patch, (sts[0], sts[k], sts[k + 1]),
                      None if not plate else (_plate_uv(sts[0], w_m, h_m, span),
                                              _plate_uv(sts[k], w_m, h_m, span),
                                              _plate_uv(sts[k + 1], w_m, h_m, span)))
            if first is None:
                first = poly
        account['fan'] += built
    else:
        refuse('law face %s carries unknown tessellation kind %r' % (face_id, kind))
    declared = _key(face, 'triangles', 'face %s' % face_id)
    if declared != built:
        refuse('law face %s declares %d triangles, its tessellation builds %d'
               % (face_id, declared, built))
    # The winding audit: the law's normal is derived from the same ordered loop
    # (normalOf) and to_b preserves orientation, so the first polygon's bmesh
    # normal must agree with the rotated law normal — a flip would be a build bug.
    first.normal_update()
    expected_normal = to_b(normal)
    n = first.normal
    if n.x * expected_normal[0] + n.y * expected_normal[1] + n.z * expected_normal[2] < 0.5:
        refuse('law face %s winds against its normal' % face_id)
    account['faces'] += 1
    if patch is not None:
        account['patches'] += 1
    account['expected'] += declared


# Bake-only exceptions to the one-object-per-slot construction. These are law
# CLASS ids and SLOT ids; object names, instance order and heights are not keys.
# A private material is essential: two objects sharing one material would still
# receive the same node strength. Export mode retains the original slot mesh.
BAKE_CLASS_SPLIT_SLOTS = {
    'dais-standards': frozenset({'chandelier-flame'}),
}
def build_slot_meshes(collection, materials, build_all):
    """Build in slot/law order, with private class emitters in bake mode only.
    Export mode remains one merged mesh per slot. In bake mode the standards'
    flame faces are routed, not copied, to a separate object and material.
    Slot accounting remains aggregate; chart allocation and adopted-host UVs
    still follow the original single law traversal.
    """
    parts = []
    for slot in range(len(SLOT_IDS)):
        name = SLOT_IDS[slot]
        obj, bm = _new_part(collection, name)
        _layers(bm)
        account = {'faces': 0, 'patches': 0, 'quads': 0, 'fan': 0, 'expected': 0, 'built': 0}
        ACCOUNT[name] = account
        class_parts = {}
        for group in CLASSES:                       # law order
            class_id = group.get('id')
            adopt_host = ADOPTED_HOSTS.get(class_id)
            split_class = (
                build_all
                and name in BAKE_CLASS_SPLIT_SLOTS.get(class_id, ())
            )
            for instance in group['instances']:     # law order
                for face in _key(instance, 'faces', 'instance %s'
                                 % instance.get('id', '?')):
                    if face.get('materialSlot') != slot:
                        continue
                    build_this = build_all or face['visibility'] == 'exported'
                    target_bm = bm
                    target_account = account
                    if split_class and build_this:
                        if class_id not in class_parts:
                            part_name = '%s__%s' % (name, class_id)
                            class_obj, class_bm = _new_part(collection, part_name)
                            _layers(class_bm)
                            class_mat = materials[name].copy()
                            class_mat.name = part_name
                            class_mat['bake_class_id'] = class_id
                            class_mat['bake_slot_id'] = name
                            class_obj['bake_class_id'] = class_id
                            class_obj['bake_slot_id'] = name
                            class_obj.data.materials.append(class_mat)
                            class_parts[class_id] = (class_obj, class_bm)
                            # The private part keeps its OWN account: the per-mesh
                            # triangle gate (_finish_all) reads ACCOUNT[obj.name],
                            # so the routed faces' law counts belong here, not on
                            # the parent slot (whose built mesh no longer carries
                            # them). build_summary folds these back into the
                            # slot's row, so the summary stays per-slot = per-draw.
                            ACCOUNT[part_name] = {'faces': 0, 'patches': 0, 'quads': 0,
                                                  'fan': 0, 'expected': 0, 'built': 0,
                                                  'slot': name}
                        target_bm = class_parts[class_id][1]
                        target_account = ACCOUNT['%s__%s' % (name, class_id)]
                    build_face(target_bm, face, target_account, build_this, adopt_host)
        if account['faces'] == 0:
            refuse('slot %s (index %d) built no faces' % (name, slot))
        obj.data.materials.append(materials[name])
        parts.append(_finish(obj, bm))
        for class_obj, class_bm in class_parts.values():
            parts.append(_finish(class_obj, class_bm))
    return parts


# ---- the summary (the sibling shape: per-mesh triangles/faces/draw materials) ----
def build_summary():
    meshes = {}
    # The bake-only class splits (BAKE_CLASS_SPLIT_SLOTS) keep private ACCOUNTS
    # ('<slot>__<class>'); fold them back into their slot's row so the summary
    # stays per-slot = per-draw in both modes.
    folded = {}
    for key, acct in ACCOUNT.items():
        if isinstance(acct, dict) and 'slot' in acct:
            folded.setdefault(acct['slot'], []).append(acct)
    for name in SLOT_IDS:
        account = ACCOUNT[name]
        faces = account['faces']
        patches = account['patches']
        built = account['built']
        for acct in folded.get(name, ()):
            faces += acct['faces']
            patches += acct['patches']
            built += acct['built']
        meshes[name] = {'faces': faces,
                        'lmPatches': patches,
                        'materials': [name],
                        'triangles': built}
    drawn = 0
    bake_only = 0
    class_rows = {}
    sources = set()
    for group in CLASSES:
        cid = _key(group, 'id', 'class')
        sources.add(_key(group, 'source', 'class %s' % cid))
        exported_faces = bake_only_faces = 0
        exported_tris = bake_only_tris = 0
        for instance in group['instances']:
            for face in _key(instance, 'faces', 'instance of class %s' % cid):
                if face['visibility'] == 'exported':
                    exported_faces += 1
                    exported_tris += _key(face, 'triangles', 'face %s' % face['id'])
                else:
                    bake_only_faces += 1
                    bake_only_tris += _key(face, 'triangles', 'face %s' % face['id'])
        drawn += exported_tris
        bake_only += bake_only_tris
        class_rows[cid] = {'bakeOnlyFaces': bake_only_faces,
                           'bakeOnlyTriangles': bake_only_tris,
                           'count': group.get('count'),
                           'exportedFaces': exported_faces,
                           'exportedTriangles': exported_tris}
    for row in SLOTS_ROWS:
        sources.add(_key(row, 'source', 'law.materialSlots'))
    return {
        'room': ROOM_ID,
        'schema': SCHEMA,
        'meshes': meshes,
        'trianglesDrawn': drawn,
        'trianglesUnique': drawn,      # no instancing credit (the census basis)
        'trianglesBakeOnly': bake_only,
        'draws': len(meshes),
        'lm': {'canvasM': CHART.canvas_m,
               'padM': CHART.pad_m,
               'minPatchM': CHART.min_m,
               'patches': len(CHART.patches),
               'totalPatchArea': LM['totalPatchArea'],
               'densityShellPxPerM': LM['densityShellPxPerM'],
               'densityFinalPxPerM': LM['densityFinalPxPerM'],
               'shellRes': CHART.shell_res,
               'finalRes': int(LM['finalRes'])},
        'slots': list(SLOT_IDS),
        'declared': {
            'lawSchema': LAW_SCHEMA,
            'frame': {'X0': FRAME['X0'], 'AXIS_Z': FRAME['AXIS_Z'],
                      'FLOOR_Y': FRAME['FLOOR_Y'], 'CEILING_Y': FRAME['CEILING_Y']},
            'bounds': {'min': FRAME['bounds']['min'], 'max': FRAME['bounds']['max']},
            'box': {'min': BOX['min'], 'max': BOX['max']},
            'classes': class_rows,
            'sources': sorted(sources),
            'caps': CAPS,
            'zero': 'no runtime JS; data only',
        },
    }


# ---- the bake-mode layout write (the bake side's verification input) -------------
# Under ZIMNY_BAKE=1 the builder writes the layout the bake verifies:
# {res, canvasM, padM, minPatchM, patches: {faceId: {x, y, w, h}}} — the placed
# islands in METRES (res = the shell resolution), honouring ZIMNY_LM_LAYOUT_OUT
# (tools/bpy/bake.py build_room) when set. No layoutHash key anywhere
# (asset.mjs's layout-identity gate stays dormant for this room).

def write_lm_layout(stage):
    env = os.environ.get('ZIMNY_LM_LAYOUT_OUT')
    path = env if env else os.path.join(stage, 'lm', 'cells.json')
    parent = os.path.dirname(path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    block = {
        'res': CHART.shell_res,
        'canvasM': CHART.canvas_m,
        'padM': CHART.pad_m,
        'minPatchM': CHART.min_m,
        'patches': {patch.name: {'x': patch.x, 'y': patch.y,
                                 'w': patch.island_w, 'h': patch.island_h}
                    for patch in CHART.patches},
    }
    with open(path, 'w', encoding='utf-8') as handle:
        json.dump(block, handle, sort_keys=True, indent=2, allow_nan=False)
        handle.write('\n')


# ---- export (the jordan flag set, verbatim) ---------------------------------------
def export_glb(path):
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        export_apply=True,
        export_tangents=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_yup=True,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        use_selection=False)


# ---- the stage handoff (the sibling rooms' INT grammar) ---------------------------
def stage_dir():
    argv = sys.argv
    for flag in ('--out', '--stage'):
        if flag in argv:
            index = argv.index(flag) + 1
            if index >= len(argv):
                refuse('%s requires a path' % flag)
            return os.path.abspath(argv[index])
    for arg in argv:
        if arg.startswith('--out=') or arg.startswith('--stage='):
            return os.path.abspath(arg.split('=', 1)[1])
    if '--' in argv and len(argv) > argv.index('--') + 1:
        rest = argv[argv.index('--') + 1:]
        if rest and not rest[0].startswith('-'):
            return os.path.abspath(rest[0])
    env = os.environ.get('ZIMNY_STAGE_DIR') or os.environ.get('ZIMNY_STAGE')
    if env:
        return os.path.abspath(env)
    return os.path.join(os.getcwd(), 'node_modules', '.cache', 'zimny-asset-stage', ROOM_ID)


def room_arg():
    argv = sys.argv
    if '--room' in argv:
        index = argv.index('--room') + 1
        if index >= len(argv):
            refuse('--room requires a value')
        return argv[index]
    return None


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    collection = bpy.data.collections.new(COLLECTION_NAME)
    scene.collection.children.link(collection)
    return collection


def stage_plates(stage):
    """Copy the rastered plates into the stage's tex/ dir verbatim — the exact names
    tools/gltf/st-george.mjs's stageTextures/encodeTextures consume (tex/<slot>.png).
    The ornament plates come from the two palettes; the picture plates from their own
    full drawings (S1: eagle, relief)."""
    tex_dir = os.path.join(stage, 'tex')
    os.makedirs(tex_dir, exist_ok=True)
    for slot, palette in ORNAMENT_PLATES.items():
        src = os.path.join(SCRIPT_DIR, 'st-george-ornament-%s.png' % palette)
        shutil.copyfile(src, os.path.join(tex_dir, slot + '.png'))
    for slot, name in PICTURE_PLATES.items():
        shutil.copyfile(os.path.join(SCRIPT_DIR, name), os.path.join(tex_dir, slot + '.png'))


def main():
    declared_room = room_arg()
    if declared_room is not None and declared_room != ROOM_ID:
        refuse('--room %s does not name this builder (%s)' % (declared_room, ROOM_ID))
    load_law()
    global CHART
    collection = reset_scene()
    materials = make_materials()
    CHART = MetreChart(LM)
    parts = build_slot_meshes(collection, materials, build_all=BAKE)

    # The pack runs once every face is authored; the finishing is deferred to it.
    CHART.pack()
    if len(CHART.patches) != LM['patchCount']:
        refuse('packed %d lightmap patches, the law carries %d'
               % (len(CHART.patches), LM['patchCount']))
    law_faces = sum(len(_key(instance, 'faces', 'instance of class %s'
                             % group.get('id', '?'))
                         ) for group in CLASSES for instance in group['instances'])
    if BAKE:
        expected_faces = law_faces
    else:
        # DEC-005: the glb carries the exported faces only.
        expected_faces = sum(
            1 for group in CLASSES for instance in group['instances']
            for face in _key(instance, 'faces', 'instance of class %s'
                             % group.get('id', '?'))
            if face['visibility'] == 'exported')
    # The bake-only class splits (BAKE_CLASS_SPLIT_SLOTS) hold private ACCOUNTS
    # ('<slot>__<class>'); their faces are part of the law's count — fold them in.
    built_faces = sum(ACCOUNT[name]['faces'] for name in SLOT_IDS)
    built_faces += sum(acct['faces'] for acct in ACCOUNT.values()
                       if isinstance(acct, dict) and 'slot' in acct)
    if built_faces != expected_faces:
        refuse('built %d of the %s %d faces'
               % (built_faces, 'law' if BAKE else 'law exported', expected_faces))
    _finish_all()

    stage = stage_dir()
    os.makedirs(stage, exist_ok=True)
    if BAKE:
        write_lm_layout(stage)
        return

    stage_plates(stage)
    export_glb(os.path.join(stage, ROOM_ID + '.glb'))
    sys.stdout.write('ZIMNY_SUMMARY %s\n' % json.dumps(
        build_summary(), sort_keys=True, separators=(',', ':'), allow_nan=False))


main()

# The bake registration's fallback constants (bake.py chart_contract reads them from the
# builder namespace): the shell bake runs at the SHELL resolution; the step-5 final bake
# flips LM_RES to LM['finalRes'] (the metre canvas keeps the UVs resolution-independent,
# so the glb does not change). They sit after main() because the law globals exist only
# once load_law() has run inside it.
LM_RES = LM['finalRes']
LM_PAD_PX = LM['padPx']
