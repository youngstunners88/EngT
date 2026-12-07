"""
EngT mastery trophies (Word Book): bronze / silver / gold star medallions, rendered headless.
  blender -b --factory-startup --python-exit-code 1 -P scripts/art/trophies.py -- <out_dir>
Data API only (no operators). Metal base colours are measured F0 albedos (blender-pbr-materials): gold, silver, bronze.
Writes trophy-<tier>.png (256 px, transparent) and prints a JSON line with geometry stats.
"""
import bpy, bmesh, math, sys, json, os
from mathutils import Vector

out_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp"
os.makedirs(out_dir, exist_ok=True)
scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob

# Disc: a 64-sided cylinder lying in XZ, facing the camera (−Y).
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=64, radius1=1.0, radius2=1.0, depth=0.16)
bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.radians(90), 3, "X"))
disc = mesh_obj("SM_Medal_Disc", bm)
bev = disc.modifiers.new("Bevel", "BEVEL")
bev.width = 0.035
bev.segments = 3
bev.limit_method = "ANGLE"
disc.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")

# Rim: a torus ring proud of the face.
bm = bmesh.new()
segs, ring = 64, 10
R, r = 0.9, 0.045
verts = []
for i in range(segs):
    a = 2 * math.pi * i / segs
    row = []
    for j in range(ring):
        b = 2 * math.pi * j / ring
        x = (R + r * math.cos(b)) * math.cos(a)
        z = (R + r * math.cos(b)) * math.sin(a)
        y = -0.08 + r * math.sin(b)
        row.append(bm.verts.new((x, y, z)))
    verts.append(row)
for i in range(segs):
    for j in range(ring):
        bm.faces.new((verts[i][j], verts[(i + 1) % segs][j], verts[(i + 1) % segs][(j + 1) % ring], verts[i][(j + 1) % ring]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
rim = mesh_obj("SM_Medal_Rim", bm)

# Star: a 5-point star prism standing off the front face.
bm = bmesh.new()
pts = []
for k in range(10):
    a = math.pi / 2 + k * math.pi / 5
    rad = 0.62 if k % 2 == 0 else 0.26
    pts.append(bm.verts.new((rad * math.cos(a), -0.08, rad * math.sin(a))))
face = bm.faces.new(pts)
ext = bmesh.ops.extrude_face_region(bm, geom=[face])
moved = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
bmesh.ops.translate(bm, verts=moved, vec=(0, -0.12, 0))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
star = mesh_obj("SM_Medal_Star", bm)
sb = star.modifiers.new("Bevel", "BEVEL")
sb.width = 0.02
sb.segments = 2

METALS = {"bronze": (0.70, 0.40, 0.18), "silver": (0.972, 0.960, 0.915), "gold": (1.0, 0.766, 0.336)}

def metal(name, rgb, rough):
    m = bpy.data.materials.new(name)
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = rough
    return m

# Camera and three-point light.
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 85
cam = bpy.data.objects.new("CA_Main", cam_data)
scene.collection.objects.link(cam)
cam.location = (1.2, -7.2, 1.0)
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam
for name, loc, power, size in [("Key", (3, -4, 3), 900, 2.5), ("Fill", (-4, -3, 0.5), 300, 4), ("Rim", (0, 3, 3), 700, 2)]:
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = power
    ld.size = size
    lo = bpy.data.objects.new(f"LT_{name}", ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
world = bpy.data.worlds.new("W")
scene.world = world
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.35, 0.3, 0.45, 1)
bg.inputs["Strength"].default_value = 0.6

r = scene.render
try:
    r.engine = "CYCLES"
except TypeError as e:
    print(e)
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
r.film_transparent = True
r.resolution_x = r.resolution_y = 256
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"  # saturated metals read better as small game icons than AgX

dg = bpy.context.evaluated_depsgraph_get()
tris = 0
for ob in (disc, rim, star):
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    ev.to_mesh_clear()

written = []
for tier, rgb in METALS.items():
    body = metal(f"M_{tier}", rgb, 0.32)
    shine = metal(f"M_{tier}_polish", rgb, 0.14)
    for ob, mat in ((disc, body), (rim, shine), (star, shine)):
        ob.data.materials.clear()
        ob.data.materials.append(mat)
    r.filepath = os.path.join(out_dir, f"trophy-{tier}.png")
    bpy.ops.render.render(write_still=True)
    written.append(r.filepath)
print("@@JSON@@" + json.dumps({"tris": tris, "objects": 3, "files": written, "dims": [round(v, 3) for v in disc.dimensions]}))
