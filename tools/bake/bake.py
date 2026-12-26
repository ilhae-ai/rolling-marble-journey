# 정지 물체의 빛을 Cycles 로 베이크한다.  python bake.py <내보낸 위치> <층: sky|sun|lamp|direct> <축소율> <샘플 수> [스레드 수]
#   sky 하늘빛  sun 햇빛의 반사광(간접광만)  lamp 전구  direct 태양이 직접 보이는 비율(0~1)
import bpy, json, sys, time, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

D, layer, scale, spp = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4])
threads = int(sys.argv[5]) if len(sys.argv) > 5 else 0
S = json.load(open(f'{D}/scene.json')); L = S['light']
load = lambda n, t: np.fromfile(f'{D}/{n}.bin', dtype=t)
P, N, UV, I, SL = load('pos', 'f4').reshape(-1, 3), load('nrm', 'f4').reshape(-1, 3), load('uv', 'f4').reshape(-1, 2), load('idx', 'u4').reshape(-1, 3), load('slot', 'u2')
to = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)  # y 가 위 → z 가 위
vec = lambda v: Vector((v[0], -v[2], v[1]))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; cy = sc.cycles
cy.device = 'CPU'; cy.samples = spp; cy.use_adaptive_sampling = False; cy.use_denoising = False
cy.max_bounces = 7; cy.diffuse_bounces = 6; cy.glossy_bounces = 2; cy.transmission_bounces = 0
cy.caustics_reflective = False; cy.caustics_refractive = False; cy.sample_clamp_indirect = 12; cy.sample_clamp_direct = 0
if threads: sc.render.threads_mode = 'FIXED'; sc.render.threads = threads
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0

def mesh(name, P, N, UV, I, slots, mats):
    me = bpy.data.meshes.new(name); n, t = len(P), len(I)
    me.vertices.add(n); me.vertices.foreach_set('co', P.astype('f4').ravel())
    me.loops.add(t * 3); me.loops.foreach_set('vertex_index', I.astype('i4').ravel())
    me.polygons.add(t); me.polygons.foreach_set('loop_start', np.arange(0, t * 3, 3, dtype='i4')); me.polygons.foreach_set('loop_total', np.full(t, 3, 'i4'))
    me.polygons.foreach_set('material_index', slots.astype('i4')); me.polygons.foreach_set('use_smooth', np.ones(t, bool))
    lay = me.uv_layers.new(name='lm'); lay.data.foreach_set('uv', UV[I.ravel()].astype('f4').ravel())
    for m in mats: me.materials.append(m)
    me.update(); me.validate(clean_customdata=False)
    if N is not None: me.normals_split_custom_set_from_vertices(N)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob

W, H = int(L['ATLAS']['width'] * scale), int(L['ATLAS']['height'] * scale)
img = bpy.data.images.new('lm', W, H, float_buffer=True, alpha=True); img.colorspace_settings.name = 'Non-Color'
mats = []
def material(name, color, image):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfDiffuse'); b.inputs[0].default_value = (*((1, 1, 1) if layer == 'direct' else color), 1)
    if layer == 'direct':  # 면의 방향을 태양 방향에 맞추면, cosθ 가 들어가지 않은 "보이는 비율"이 그대로 나온다
        g = nt.nodes.new('ShaderNodeCombineXYZ'); d = vec(L['SUN']).normalized()
        for i in range(3): g.inputs[i].default_value = d[i]
        nt.links.new(g.outputs[0], b.inputs['Normal'])
    nt.links.new(b.outputs[0], o.inputs[0]); t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; nt.nodes.active = t; t.select = True
    return m
for s in S['slots']:
    c = [x * (0.55 if s['cls'] == 1 else 1) for x in s['color']]  # 금속은 거울면이므로 산란광은 적게
    mats.append(material(s['name'], c, img))
t0 = time.time()
ob = mesh('scene', to(P), to(N), UV, I, SL, mats)

# --- 광원 ---
w = L['WINDOW']
if layer == 'sky':
    a = bpy.data.lights.new('sky', 'AREA'); a.shape = 'RECTANGLE'
    dy, dz = 144.0, 160.0; a.size, a.size_y = dz, dy
    A = dy * dz; m = max(L['SKY_L']); a.color = [c / m for c in L['SKY_L']]; a.energy = m * A * np.pi  # 면광원: 복사 휘도 = energy/(π A)
    o = bpy.data.objects.new('sky', a); sc.collection.objects.link(o)
    o.matrix_world = Matrix.Translation(vec([w['x'] - 7, 86.0, -32.0])) @ Vector((1, 0, 0)).to_track_quat('-Z', 'Y').to_matrix().to_4x4() @ Matrix.Identity(4)
elif layer in ('sun', 'direct'):
    a = bpy.data.lights.new('sun', 'SUN'); m = max(L['SUN_L']) if layer == 'sun' else 1; a.color = [c / m for c in L['SUN_L']] if layer == 'sun' else (1, 1, 1); a.energy = m * np.pi; a.angle = 0.0093
    o = bpy.data.objects.new('sun', a); sc.collection.objects.link(o); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (-vec(L['SUN'])).to_track_quat('-Z', 'Y')
else:
    a = bpy.data.lights.new('lamp', 'POINT'); a.shadow_soft_size = 1.1; a.color = (1, 1, 1); a.energy = L['LAMP_I'] * 4 * np.pi * np.pi / np.pi
    a.energy = L['LAMP_I'] * 4 * np.pi ** 2  # 점광원: 복사 강도 I = energy/(4π²)
    o = bpy.data.objects.new('lamp', a); sc.collection.objects.link(o); o.location = vec(S['bulb'])

flt = {'INDIRECT'} if layer == 'sun' else {'DIRECT'} if layer == 'direct' else {'DIRECT', 'INDIRECT'}
def bake(target, image, samples, margin):
    cy.samples = samples
    for x in bpy.data.objects: x.select_set(False)
    target.select_set(True); bpy.context.view_layer.objects.active = target
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=flt, margin=margin, margin_type='EXTEND', use_clear=True)
    px = np.empty(image.size[0] * image.size[1] * 4, 'f4'); image.pixels.foreach_get(px)
    return px.reshape(image.size[1], image.size[0], 4)

def visible(target, image):
    """그림자 있음을 그림자 없음으로 나눠 "보이는 비율"로 만든다(Cycles 가 법선 기울기에 따라 넣는 감광을 상쇄)"""
    v = bake(target, image, spp, 0); a.use_shadow = False; full = bake(target, image, 4, 0); a.use_shadow = True
    v[..., :3] = np.where(full[..., :1] > 0.02, v[..., :1] / np.maximum(full[..., :1], 0.02), 0); return v

t1 = time.time(); px = visible(ob, img) if layer == 'direct' else bake(ob, img, spp, 0); print(f'{layer}: 준비 {t1-t0:.0f}s 베이크{W}x{H} {spp}spp {time.time()-t1:.0f}s', flush=True)
np.save(f'{D}/{layer}.npy', px.astype('f2'))

if layer == 'direct':  # 책상 상판만은 그림자 윤곽이 잘 보이므로 전용의 세밀한 맵으로 만든다
    k = L['DESKMAP']; dw, dh = int(k['width'] * scale), int(k['height'] * scale); x, z = k['w'] / 2, k['d'] / 2
    Id = bpy.data.images.new('desk', dw, dh, float_buffer=True, alpha=True); Id.colorspace_settings.name = 'Non-Color'
    pl = mesh('deskmap', to(np.array([[-x, 0.004, -z], [x, 0.004, -z], [x, 0.004, z], [-x, 0.004, z]], 'f4')), None, np.array([[0, 1], [1, 1], [1, 0], [0, 0]], 'f4'), np.array([[0, 2, 1], [0, 3, 2]]), np.zeros(2, 'i4'), [material('d', (1, 1, 1), Id)])
    for f in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow', 'visible_camera'): setattr(pl, f, False)
    t2 = time.time(); np.save(f'{D}/desk.npy', visible(pl, Id).astype('f2')); print(f'direct: 책상{dw}x{dh} {time.time()-t2:.0f}s', flush=True); sys.exit(0)

# --- 밝기 격자: 각 점에 6 방향의 아주 작은 면을 두고, 그 면이 받는 빛을 잰다 ---
pr = L['PROBES']; nx, ny, nz = pr['size']; n = nx * ny * nz
gx, gy, gz = np.meshgrid(np.arange(nx), np.arange(ny), np.arange(nz), indexing='ij')
C = np.stack([pr['min'][0] + gx * pr['step'][0], pr['min'][1] + gy * pr['step'][1], pr['min'][2] + gz * pr['step'][2]], -1).reshape(-1, 3)
dirs = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], 'f4')
Ip = bpy.data.images.new('pr', n // 32 * 1 if False else 512, -(-n * 6 // 512), float_buffer=True, alpha=True); Ip.colorspace_settings.name = 'Non-Color'
iw, ih = Ip.size; V, U, T = [], [], []; e = 0.02
k = np.arange(n * 6); c = np.repeat(C, 6, 0); d = np.tile(dirs, (n, 1)); a = np.where(np.abs(d[:, 1:2]) > 0.5, [[1, 0, 0]], [[0, 1, 0]]).astype('f4'); u = np.cross(a, d); v = np.cross(d, u)
corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
VV = np.stack([c + (u * s + v * t) * e + d * e for s, t in corners], 1).reshape(-1, 3)
cu, cv = (k % iw), (k // iw)
UU = np.stack([np.stack([(cu + 0.5 + s * 0.499) / iw, (cv + 0.5 + t * 0.499) / ih], 1) for s, t in corners], 1).reshape(-1, 2)
q = k[:, None] * 4; TT = np.concatenate([q + [0, 1, 2], q + [0, 2, 3]], 1).reshape(-1, 3)
po = mesh('probes', to(VV), None, UU, TT, np.zeros(len(TT), 'i4'), [material('p', (0.8, 0.8, 0.8), Ip)])
for f in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow', 'visible_camera'): setattr(po, f, False)
t2 = time.time(); pp = bake(po, Ip, max(64, spp * 4), 0).reshape(-1, 4)[: n * 6, :3].reshape(n, 6, 3); print(f'{layer}: 격자 {n} 점{time.time()-t2:.0f}s', flush=True)
np.save(f'{D}/{layer}_probe.npy', pp.astype('f4'))
if layer == 'sky':  # 물체 안쪽에 묻힌 점을 찾는다
    bvh = BVHTree.FromPolygons([tuple(x) for x in to(P)], [tuple(x) for x in I.tolist()])
    rays = [Vector((x, y, z)).normalized() for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)]
    bad = np.zeros(n, bool)
    for i, p in enumerate(to(C)):
        b = 0; near = 1e9
        for r in rays:
            h = bvh.ray_cast(Vector(p), r)
            if h[0] is not None and h[1].dot(r) > 0: b += 1
        bad[i] = b >= 7
    np.save(f'{D}/bad.npy', bad); print('묻힌 점',bad.sum(), '/', n)
