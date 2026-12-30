"""Shared stage: one camera family, one light, one black floor. 1 unit is about 6 cm for the record."""
import bpy, sys, math, time, os
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FINAL = 'final' in ARGS

def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    if s.world is None: s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get('Background') or s.world.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (.6, .75, 1, 1); bg.inputs[1].default_value = .0015
    s.render.engine = 'CYCLES'
    c = s.cycles
    if 'metal' in ARGS:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'METAL'; p.get_devices()
        for d in p.devices: d.use = d.type == 'METAL'
        c.device = 'GPU'
    else:                                              # the processor, 4 threads: dima may be playing
        c.device = 'CPU'; c.denoising_use_gpu = False
        s.render.threads_mode = 'FIXED'; s.render.threads = 4
    c.samples = 512 if FINAL else 64
    c.use_adaptive_sampling = True; c.adaptive_threshold = .008 if FINAL else .04
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 8; c.sample_clamp_indirect = 4; c.blur_glossy = .3
    s.render.resolution_x, s.render.resolution_y = 1156, 850
    s.render.resolution_percentage = 100 if FINAL else (50 if 'half' in ARGS else 25)
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_depth = '16' if FINAL else '8'
    return s

def polar(az, el, d, at=(0, 0, 0)):
    a, e = math.radians(az), math.radians(el)
    return Vector(at) + d * Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))

def aim(o, at):
    o.rotation_euler = (Vector(at) - o.location).to_track_quat('-Z', 'Y').to_euler()

def camera(at=(0, 0, 0), pitch=30, az=-90, dist=6.14, focus=None, fstop=5.6):
    cd = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cd)
    bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    cd.lens = 85; cd.clip_start = .01
    o.location = polar(az, pitch, dist, at); aim(o, at)
    cd.dof.use_dof = True; cd.dof.aperture_fstop = fstop
    cd.dof.focus_distance = (Vector(focus or at) - o.location).length
    return o

def strip(name, loc, at, w, h, power, color=(1, 1, 1), spread=180, roll=0):
    """Area light: w is the narrow side."""
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size = w; l.size_y = h
    l.energy = power; l.color = color; l.spread = math.radians(spread)
    o = bpy.data.objects.new(name, l); bpy.context.collection.objects.link(o)
    o.location = loc; aim(o, at); o.rotation_euler.rotate_axis('Z', math.radians(roll))
    return o

def light(at=(0, 0, 0), az=95, el=72, power=220, edge=60, back=.12):
    """The one light of the set: a narrow strip high behind, a weak strip low at the right, a faint round glow far behind."""
    k = strip('key', polar(az, el, 7, at), at, .35, 3.2, power, (1, .97, .93))
    e = strip('edge', polar(-28, 16, 7, at), at, .25, 3.0, edge, (.93, .96, 1))
    m = bpy.data.materials.new('back'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    c = t.nodes.new('ShaderNodeTexCoord'); g = t.nodes.new('ShaderNodeTexGradient'); g.gradient_type = 'QUADRATIC_SPHERE'
    s = t.nodes.new('ShaderNodeMath'); s.operation = 'MULTIPLY'; s.inputs[1].default_value = back
    em = t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (.93, .96, 1, 1); o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(c.outputs['Object'], g.inputs[0]); t.links.new(g.outputs[1], s.inputs[0]); t.links.new(s.outputs[0], em.inputs[1]); t.links.new(em.outputs[0], o.inputs[0])
    p = grid('back', np.array([[[-1, -1, 0], [-1, 1, 0]], [[1, -1, 0], [1, 1, 0]]], float), m)
    p.scale = (5, 3.2, 1); p.location = polar(66, 20, 9, at); aim(p, at)
    for o in (k, e, p): o.visible_camera = False
    return k, e, p

def mat(name, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for n, v in k.items(): b.inputs[n.replace('_', ' ')].default_value = v
    return m, b, m.node_tree

def grid(name, P, m, close_u=False, close_v=False, smooth=True):
    """P is (nu, nv, 3). Quads, fast."""
    nu, nv, _ = P.shape
    i = np.arange(nu if close_u else nu - 1); j = np.arange(nv if close_v else nv - 1)
    I, J = np.meshgrid(i, j, indexing='ij'); I2, J2 = (I + 1) % nu, (J + 1) % nv
    q = np.stack([I * nv + J, I2 * nv + J, I2 * nv + J2, I * nv + J2], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.vertices.add(nu * nv); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.astype(np.int32).ravel())
    me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.validate()
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(m)
    return o

def floor(z=0, rough=.32, color=.006, grain=.02, spec=.14):
    m, b, t = mat('floor', Base_Color=(color, color, color * 1.05, 1), Roughness=rough, Specular_IOR_Level=spec)
    if grain:
        n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 220; n.inputs['Detail'].default_value = 2
        g = t.nodes.new('ShaderNodeNewGeometry'); t.links.new(g.outputs['Position'], n.inputs['Vector'])
        bu = t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = grain; bu.inputs['Distance'].default_value = .01
        t.links.new(n.outputs[0], bu.inputs['Height']); t.links.new(bu.outputs[0], b.inputs['Normal'])
    a = np.array([[[-30, -30, z], [-30, 30, z]], [[30, -30, z], [30, 30, z]]], float)
    return grid('floor', a, m)

def shoot(name):
    s = bpy.context.scene
    out = os.path.join(HERE, f'{name}.png' if FINAL else f'draft/{name}.png')
    s.render.filepath = out; t = time.time(); bpy.ops.render.render(write_still=True)
    print(f'DONE {out} {time.time() - t:.1f}s')
