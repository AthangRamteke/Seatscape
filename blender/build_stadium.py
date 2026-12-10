"""
Seatscape stadium shell builder (Blender 5.x, run headless).

Builds the stadium "building" (terraces, tier fronts, hospitality deck,
columns, facade, fins, roof, rafters) from the same venue JSON the website
uses, bakes soft shadowing (AO) and daylight bounce light into lightmaps with
Cycles, and exports:

    <out>/shell.glb        geometry; UV0 is the lightmap UV, Draco-compressed
    <out>/<group>_ao.jpg   ambient occlusion (linear, grey)
    <out>/<group>_gi.jpg   daylight bounce light (sRGB-encoded, divided by giScale)
    <out>/shell.json       manifest: groups, files, giScale
    <out>/preview.png      a quick render, for checking the model

Seats, crowd, LED boards, lights and labels stay in the website's code: seats
must stay clickable and tied to booking data.

Usage (from the project root):
    D:\\blender.exe -b --factory-startup -P blender/build_stadium.py -- \\
        --venue src/data/venues/marine-drive-oval.json \\
        --out public/models/marine-drive-oval [--quick]

Coordinates: the website (three.js) is Y-up with the pitch running along Z.
Blender is Z-up. A three.js point (x, y, z) is Blender (x, -z, y); the glTF
exporter converts back, so the GLB lines up with the code-generated seats.
"""

import argparse
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

TAU = math.pi * 2
RING_SEGMENTS = 360  # 1 degree facets, same as the website's procedural shell
CHUNKS = 16  # each swept ring is cut into this many UV islands

# ----------------------------------------------------------------------------
# arguments

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--venue", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--hdri", default="public/hdri/day_sky_2k.hdr")
ap.add_argument("--quick", action="store_true", help="low samples / small maps, for testing")
args = ap.parse_args(argv)

venue = json.load(open(args.venue, encoding="utf-8"))
os.makedirs(args.out, exist_ok=True)
QUICK = args.quick
t_start = time.time()


def log(*a):
    print(f"[shell {time.time() - t_start:6.1f}s]", *a, flush=True)


# Day lighting: must match src/scene/theme.ts (THEMES.day)
SUN_DIR_THREE = (128.0, 170.0, 87.0)  # keyPos, same direction as the sun in the HDRI
SUN_STRENGTH = 2.6  # theme.day.key
SKY_STRENGTH = 0.55  # theme.day.env

# bake groups: map size and samples
GROUPS = {
    "stands": {"size": 1024 if QUICK else 4096},
    "roof": {"size": 512 if QUICK else 2048},
    "facade": {"size": 512 if QUICK else 2048},
}
AO_SAMPLES = 16 if QUICK else 128
GI_SAMPLES = 16 if QUICK else 256

# material kinds -> albedo used for the bake (the website applies its own look by kind)
ALBEDO = {
    "tread": (0.36, 0.37, 0.38),
    "riser": (0.17, 0.18, 0.19),
    "wall": (0.62, 0.61, 0.58),
    "fascia": (0.08, 0.09, 0.11),
    "soffit": (0.22, 0.23, 0.25),
    "deck": (0.40, 0.39, 0.37),
    "facade": (0.12, 0.13, 0.15),
    "fin": (0.80, 0.81, 0.82),
    "roof_top": (0.82, 0.83, 0.84),
    "roof_under": (0.55, 0.56, 0.58),
    "roof_edge": (0.06, 0.07, 0.09),
    "steel": (0.45, 0.47, 0.50),
}


def b(x, y, z):
    """three.js coordinates -> Blender coordinates."""
    return Vector((x, -z, y))


# ----------------------------------------------------------------------------
# scene reset


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device = "CPU"
    for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                device = kind
                break
        except Exception:
            continue
    sc.cycles.device = "GPU" if device != "CPU" else "CPU"
    log("render device:", device, [d.name for d in prefs.devices if d.use])


# ----------------------------------------------------------------------------
# materials


def make_material(name, kind):
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    col = ALBEDO[kind]
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.85
    if kind == "steel":
        bsdf.inputs["Metallic"].default_value = 0.0  # keep bounce diffuse for the bake
    mat["kind"] = kind
    return mat


# ----------------------------------------------------------------------------
# ellipse helpers (same maths as src/data/layout.ts)


def ellipse_point(A, B, theta, y):
    return (A * math.sin(theta), y, -B * math.cos(theta))


def ellipse_normal(A, B, theta):
    """Outward horizontal normal of the ellipse at theta (three.js x, z)."""
    nx, nz = math.sin(theta) / A, -math.cos(theta) / B
    l = math.hypot(nx, nz)
    return nx / l, nz / l


def tier_depth(t):
    return t["rows"] * t["rowDepth"]


def tier_top(t):
    return t["baseHeight"] + t["rows"] * t["riser"]


# ----------------------------------------------------------------------------
# mesh building


class MeshBuilder:
    """Accumulates faces with per-face material kinds and lightmap UVs (in metres)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("lightmap")
        self.kinds = []  # material kind per face, in creation order
        self.island_offset = 0.0  # keeps islands apart before packing

    def face(self, pts, uvs, kind, want_normal=None):
        verts = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(verts)
        if want_normal is not None:
            f.normal_update()
            if f.normal.dot(want_normal) < 0:
                f.normal_flip()
                uvs = [uvs[0]] + list(reversed(uvs[1:]))
        for loop, uv in zip(f.loops, uvs):
            loop[self.uv].uv = uv
        self.kinds.append(kind)
        return f

    def sweep(self, A0, B0, profile, kinds, t0=0.0, t1=TAU, segments=RING_SEGMENTS, chunks=CHUNKS):
        """Sweep a 2D profile [(depth, y), ...] around an ellipse with semi-axes A0, B0.

        Segment i of the profile uses kinds[i]. The visible side of each segment
        is on its left (normal = (-dy, dd) in (depth, y)). Each angular chunk is
        one UV island: u = distance along the profile, v = distance around.
        """
        seg_per_chunk = max(1, segments // chunks)
        n_chunks = max(1, segments // seg_per_chunk)
        # cumulative profile length
        s = [0.0]
        for i in range(1, len(profile)):
            d0, y0 = profile[i - 1]
            d1, y1 = profile[i]
            s.append(s[-1] + math.hypot(d1 - d0, y1 - y0))
        for c in range(n_chunks):
            ta = t0 + (t1 - t0) * c / n_chunks
            tb = t0 + (t1 - t0) * (c + 1) / n_chunks
            thetas = [ta + (tb - ta) * k / seg_per_chunk for k in range(seg_per_chunk + 1)]
            # arc length along the outermost profile point, for v
            dmax = max(p[0] for p in profile)
            arc = [0.0]
            for k in range(1, len(thetas)):
                p0 = ellipse_point(A0 + dmax, B0 + dmax, thetas[k - 1], 0)
                p1 = ellipse_point(A0 + dmax, B0 + dmax, thetas[k], 0)
                arc.append(arc[-1] + math.hypot(p1[0] - p0[0], p1[2] - p0[2]))
            u0 = self.island_offset
            self.island_offset += s[-1] + 2.0
            for i in range(len(profile) - 1):
                (d0, y0), (d1, y1) = profile[i], profile[i + 1]
                if abs(d1 - d0) < 1e-6 and abs(y1 - y0) < 1e-6:
                    continue
                dd, dy = d1 - d0, y1 - y0
                n2 = (-dy, dd)  # (depth, y) visible-side normal
                for k in range(seg_per_chunk):
                    ta_, tb_ = thetas[k], thetas[k + 1]
                    tm = (ta_ + tb_) / 2
                    nx, nz = ellipse_normal(A0 + (d0 + d1) / 2, B0 + (d0 + d1) / 2, tm)
                    want = b(nx * n2[0], n2[1], nz * n2[0])
                    q = [
                        b(*ellipse_point(A0 + d0, B0 + d0, ta_, y0)),
                        b(*ellipse_point(A0 + d1, B0 + d1, ta_, y1)),
                        b(*ellipse_point(A0 + d1, B0 + d1, tb_, y1)),
                        b(*ellipse_point(A0 + d0, B0 + d0, tb_, y0)),
                    ]
                    uv = [
                        (u0 + s[i], arc[k]),
                        (u0 + s[i + 1], arc[k]),
                        (u0 + s[i + 1], arc[k + 1]),
                        (u0 + s[i], arc[k + 1]),
                    ]
                    self.face(q, uv, kinds[i], want)

    def box(self, center, size, yaw, kind, pitch=0.0):
        """Axis box in three.js coords: size (w, h, l) along local x, y, z; yaw about y."""
        cx, cy, cz = center
        w, h, l = size
        cyw, syw = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)

        def P(x, y, z):
            # pitch about local x, then yaw about y
            y2, z2 = y * cp - z * sp, y * sp + z * cp
            return b(cx + x * cyw + z2 * syw, cy + y2, cz - x * syw + z2 * cyw)

        hx, hy, hz = w / 2, h / 2, l / 2
        corners = {
            (sx, sy, sz): P(sx * hx, sy * hy, sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)
        }
        faces = [
            ((1, 0, 0), [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)], (l, h)),
            ((-1, 0, 0), [(-1, -1, 1), (-1, 1, 1), (-1, 1, -1), (-1, -1, -1)], (l, h)),
            ((0, 1, 0), [(-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)], (w, l)),
            ((0, -1, 0), [(-1, -1, 1), (-1, -1, -1), (1, -1, -1), (1, -1, 1)], (w, l)),
            ((0, 0, 1), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)], (w, h)),
            ((0, 0, -1), [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)], (w, h)),
        ]
        center_b = b(cx, cy, cz)
        for _n, idx, (fu, fv) in faces:
            pts = [corners[k] for k in idx]
            fc = sum(pts, Vector()) / 4
            u0 = self.island_offset
            self.island_offset += fu + 0.5
            uv = [(u0, 0), (u0 + fu, 0), (u0 + fu, fv), (u0, fv)]
            self.face(pts, uv, kind, (fc - center_b).normalized())

    def to_object(self, materials, weld=True):
        if weld:
            # share vertices between neighbouring faces, so each chunk is one connected UV island
            bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-4)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        slot_of = {}
        for kind in self.kinds:
            if kind not in slot_of:
                slot_of[kind] = len(slot_of)
                me.materials.append(materials[kind])
        for poly, kind in zip(me.polygons, self.kinds):
            poly.material_index = slot_of[kind]
            poly.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ----------------------------------------------------------------------------
# the stadium


def build_shell(group_mats):
    L, U = venue["tiers"][0], venue["tiers"][-1]
    LD, LT = tier_depth(L), tier_top(L)
    UD, UT = tier_depth(U), tier_top(U)
    ub = U["baseHeight"]

    # ---- stands: lower + upper tier terraces -------------------------------------
    st = MeshBuilder("stands")
    lb = L["baseHeight"]
    prof, kinds = [(0.0, 0.0), (0.0, lb)], ["wall"]
    for r in range(L["rows"]):
        y = lb + r * L["riser"]
        d1 = (r + 1) * L["rowDepth"]
        prof += [(d1, y), (d1, y + L["riser"])]
        kinds += ["tread", "riser"]
    prof += [(LD, LT + 1.1), (LD + 0.3, LT + 1.1), (LD + 0.3, LT)]
    kinds += ["wall", "wall", "wall"]
    st.sweep(L["innerA"], L["innerB"], prof, kinds)

    soffit_slope = (UT - ub) / UD
    soffit = lambda d: ub - 2.4 + d * soffit_slope
    prof = [(UD + 0.3, soffit(UD + 0.3)), (0.0, ub - 2.4), (0.0, ub + 1.0), (0.18, ub + 1.0), (0.18, ub)]
    kinds = ["soffit", "fascia", "wall", "wall"]
    for r in range(U["rows"]):
        y = ub + r * U["riser"]
        d1 = (r + 1) * U["rowDepth"]
        prof += [(d1, y), (d1, y + U["riser"])]
        kinds += ["tread", "riser"]
    prof += [(UD, UT + 1.4), (UD + 0.3, UT + 1.4)]
    kinds += ["wall", "wall"]
    st.sweep(U["innerA"], U["innerB"], prof, kinds)
    stands = st.to_object(group_mats["stands"])

    # ---- facade group: deck, outer wall, hospitality columns, fins -------------------
    fa = MeshBuilder("facade")
    gap = U["innerA"] - (L["innerA"] + LD + 0.3)  # walkway between the tiers
    fa.sweep(U["innerA"], U["innerB"], [(-gap, LT), (UD + 0.3, LT)], ["deck"])
    fa.sweep(U["innerA"], U["innerB"], [(UD + 0.3, UT + 1.4), (UD + 0.3, 0.0)], ["facade"])
    # hospitality-level columns between the deck and the upper tier soffit
    for i in range(60):
        th = TAU * (i + 0.5) / 60
        d = 2.2
        x, _, z = ellipse_point(U["innerA"] + d, U["innerB"] + d, th, 0)
        top = soffit(d)
        fa.box((x, (LT + top) / 2, z), (0.5, top - LT, 0.5), th, "steel")
    # vertical fins wrapping the outer facade (website: FacadeFins)
    roof_outer, roof_inner = UD + 1.5, UD - 15
    y_outer, y_inner = UT + 5, UT + 8
    fin_h = y_outer + 0.4
    for i in range(220):
        th = TAU * i / 220
        d = UD + 1.2
        x, _, z = ellipse_point(U["innerA"] + d, U["innerB"] + d, th, 0)
        fa.box((x, fin_h / 2, z), (0.45, fin_h, 1.6), math.atan2(x, z), "fin")
    facade = fa.to_object(group_mats["facade"])

    # ---- roof group: cantilevered roof slab, rafters, back posts ---------------------
    rf = MeshBuilder("roof")
    o, i_, yo, yi = roof_outer, roof_inner, y_outer, y_inner
    prof = [
        (o, yo - 0.6),
        (i_ + 0.6, yi - 1.1),
        (i_, yi - 1.4),
        (i_, yi),
        (o + 0.3, yo),
        (o + 0.3, yo - 0.6),
        (o, yo - 0.6),
    ]
    rf.sweep(U["innerA"], U["innerB"], prof, ["roof_under", "roof_edge", "roof_edge", "roof_top", "roof_edge", "roof_edge"])
    slope = math.atan2((yi - 1.1) - (yo - 0.6), o - (i_ + 0.6))  # roof underside: drops going outward
    length = math.hypot((i_ + 0.6) - o, (yi - 1.1) - (yo - 0.6))
    for k in range(96):
        th = TAU * k / 96
        # radial rafter under the roof
        dm = (o + i_ + 0.6) / 2
        ym = ((yo - 0.6) + (yi - 1.1)) / 2 - 0.45
        x, _, z = ellipse_point(U["innerA"] + dm, U["innerB"] + dm, th, 0)
        nx, nz = ellipse_normal(U["innerA"] + dm, U["innerB"] + dm, th)
        yaw = math.atan2(nx, nz)
        rf.box((x, ym, z), (0.35, 0.8, length), yaw, "steel", pitch=slope)
        if k % 2 == 0:
            # post from the facade top up to the roof
            dp = UD + 0.15
            x2, _, z2 = ellipse_point(U["innerA"] + dp, U["innerB"] + dp, th, 0)
            y0, y1 = UT + 1.4, yo - 0.6
            rf.box((x2, (y0 + y1) / 2, z2), (0.45, y1 - y0, 0.45), yaw, "steel")
    roof = rf.to_object(group_mats["roof"])
    return {"stands": stands, "facade": facade, "roof": roof}


def build_bake_helpers(mats):
    """Objects that only shape the light: ground, field and seat rows. Not exported."""
    helpers = []
    g = MeshBuilder("bake_ground")
    fa, fb = venue["field"]["a"], venue["field"]["b"]
    g.sweep(0, 0, [(0.0, 0.0), (fa, 0.0)], ["grass"], chunks=4, segments=120)  # field
    g.sweep(0, 0, [(fa, 0.0), (400.0, 0.0)], ["ground"], chunks=4, segments=120)
    helpers.append(g.to_object(mats, weld=False))
    # seat rows: a low block per row where the seats and people sit
    sr = MeshBuilder("bake_seats")
    for t in venue["tiers"]:
        for r in range(t["rows"]):
            y = t["baseHeight"] + r * t["riser"]
            dc = (r + 0.55) * t["rowDepth"]
            prof = [(dc - 0.3, y), (dc - 0.3, y + 0.75), (dc + 0.25, y + 0.95), (dc + 0.25, y)]
            sr.sweep(t["innerA"], t["innerB"], prof, ["seats", "seats", "seats"], chunks=8, segments=180)
    helpers.append(sr.to_object(mats, weld=False))
    return helpers


# ----------------------------------------------------------------------------
# lighting for the bake: same HDRI and sun direction as the website's day mode


def setup_world():
    sc = bpy.context.scene
    world = bpy.data.worlds.new("sky")
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get("Background") or nt.nodes.new("ShaderNodeBackground")
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.abspath(args.hdri))
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = SKY_STRENGTH
    out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = SUN_STRENGTH
    sun_data.angle = math.radians(0.6)
    sun = bpy.data.objects.new("sun", sun_data)
    sc.collection.objects.link(sun)
    d = b(*SUN_DIR_THREE).normalized()
    sun.rotation_euler = d.to_track_quat("Z", "Y").to_euler()


# ----------------------------------------------------------------------------
# UV packing and baking


def pack_lightmap(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_group(name, ob, size, kind):
    """kind 'ao' or 'gi'. Returns the float image."""
    img = bpy.data.images.new(f"{name}_{kind}", size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        node = nt.nodes.get("bake_target") or nt.nodes.new("ShaderNodeTexImage")
        node.name = "bake_target"
        node.image = img
        nt.nodes.active = node
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    sc = bpy.context.scene
    margin = 8 if size <= 1024 else 16
    if kind == "ao":
        sc.cycles.samples = AO_SAMPLES
        sc.world.light_settings.distance = 3.5
        bpy.ops.object.bake(type="AO", margin=margin, use_clear=True)
    else:
        sc.cycles.samples = GI_SAMPLES
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, margin=margin, use_clear=True)
    return img


def blur(arr, radius):
    """Separable box blur x2 (approx. gaussian) on an HxWxC float array."""
    if radius <= 0:
        return arr
    out = arr
    for _ in range(2):
        for axis in (0, 1):
            k = 2 * radius + 1
            pad = [(0, 0)] * out.ndim
            pad[axis] = (radius, radius)
            p = np.pad(out, pad, mode="edge")
            c = np.cumsum(p, axis=axis)
            c = np.insert(c, 0, 0, axis=axis)
            if axis == 0:
                out = (c[k:] - c[:-k]) / k
            else:
                out = (c[:, k:] - c[:, :-k]) / k
    return out


def save_jpeg(path, rgb, quality=88):
    """rgb: HxWx3 floats in 0..1, already encoded. Written byte-for-byte (no colour management)."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = "JPEG"
    img.save(filepath=os.path.abspath(path), quality=quality)


def image_array(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[:, :, :3]


def srgb_encode(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


# ----------------------------------------------------------------------------
# preview render


def render_preview(path):
    sc = bpy.context.scene
    cam_data = bpy.data.cameras.new("preview")
    cam_data.sensor_fit = "VERTICAL"
    cam_data.angle = math.radians(45)  # website: vertical fov 45
    cam = bpy.data.objects.new("preview", cam_data)
    sc.collection.objects.link(cam)
    cam.location = b(150, 215, 225)
    target = b(48, 0, 12)
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = (640, 400) if QUICK else (1280, 800)
    sc.cycles.samples = 16 if QUICK else 64
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


# ----------------------------------------------------------------------------
# main


def main():
    reset_scene()
    group_mats = {
        g: {k: make_material(f"{g}.{k}", k) for k in ALBEDO} for g in GROUPS
    }
    helper_mats = {
        "grass": make_material("bake.grass", "tread"),
        "ground": make_material("bake.ground", "tread"),
        "seats": make_material("bake.seats", "tread"),
    }
    helper_mats["grass"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.2, 0.05, 1)
    helper_mats["ground"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.16, 0.08, 1)
    helper_mats["seats"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.12, 0.12, 1)

    log("building geometry")
    shell = build_shell(group_mats)
    helpers = build_bake_helpers(helper_mats)
    for name, ob in shell.items():
        log(f"  {name}: {len(ob.data.polygons):,} faces")
    setup_world()

    manifest = {"version": 1, "venue": venue["id"], "groups": {}}
    for name, ob in shell.items():
        size = GROUPS[name]["size"]
        log(f"packing UVs: {name}")
        pack_lightmap(ob)
        log(f"baking AO: {name} ({size}px, {AO_SAMPLES} samples)")
        ao = image_array(bake_group(name, ob, size, "ao"))[:, :, 0]
        ao = blur(ao[:, :, None], 1)[:, :, 0]
        save_jpeg(os.path.join(args.out, f"{name}_ao.jpg"), np.repeat(ao[:, :, None], 3, axis=2))
        log(f"baking daylight bounce: {name} ({GI_SAMPLES} samples)")
        gi = image_array(bake_group(name, ob, size, "gi"))
        gi = blur(gi, 2 if size >= 2048 else 1)
        scale = float(np.percentile(gi, 99.7)) or 1.0
        save_jpeg(os.path.join(args.out, f"{name}_gi.jpg"), srgb_encode(gi / scale))
        manifest["groups"][name] = {"ao": f"{name}_ao.jpg", "gi": f"{name}_gi.jpg", "giScale": round(scale, 4)}
        # the bake target node must not be exported
        for slot in ob.material_slots:
            nt = slot.material.node_tree
            n = nt.nodes.get("bake_target")
            if n:
                nt.nodes.remove(n)

    log("rendering preview")
    render_preview(os.path.join(args.out, "preview.png"))

    log("exporting GLB")
    for h in helpers:
        bpy.data.objects.remove(h, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in shell.values():
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(os.path.join(args.out, "shell.glb")),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14,
    )
    json.dump(manifest, open(os.path.join(args.out, "shell.json"), "w"), indent=2)
    log("done:", json.dumps(manifest))


main()
