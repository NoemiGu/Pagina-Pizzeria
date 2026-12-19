"""
L'Antica — hero 3D de la página de inicio: pizza de pepperoni con albahaca, diseñada desde cero.

Construye desde cero la escena completa con la API de Python de Blender (bpy): pizza, ingredientes,
albahaca y tomates cherry sobre la mesa, materiales, luces, cámara fija y 120 fotogramas de animación.
Todo es procedural (sin imágenes ni recursos externos). El fondo se renderiza transparente con un
"shadow catcher": solo quedan la pizza y sus sombras, que la web apoya sobre su fondo café espresso.

Uso
  Blender abierto (consola de Python o MCP):
      exec(open(r"C:/Pagina-Pizzeria/blender/pizza_hero.py", encoding="utf-8").read())
  Línea de comandos (construye, guarda el .blend y renderiza blender/render/frame_NNNN.png):
      blender -b -P blender/pizza_hero.py -- --render [--width 1320] [--samples 64] [--frames 1-120]

Escala: 1 unidad = 16 cm (radio de la pizza ≈ 0,93).
Línea de tiempo (la misma de site/app.js): el fotograma f corresponde a t = 1 + (f-1)/119 · 11,2
  t 1,0–1,8   pizza entera y quieta
  t 1,8–4,6   pepperoni y albahaca se despegan hacia arriba con leve giro (se ve la base)
  t 4,6–6,4   vuelven exactamente a su lugar
  t 7,2–8,6   ya asentados, un trozo se separa hacia afuera y sube un poco (con su sombra)
  t 10,1–11,7 el trozo vuelve; la escena termina igual que empezó
"""
import bpy, bmesh, math, random, os, sys
from mathutils import Vector, Matrix, Euler, noise

_f = globals().get("__file__", "") or ""
ROOT = os.path.dirname(os.path.abspath(_f)) if _f.endswith("pizza_hero.py") else r"C:/Pagina-Pizzeria/blender"
ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OPTS = dict(globals().get("PIZZA_OPTS", {}))


def _arg(name, default):
    if name in OPTS: return OPTS[name]
    if "--" + name in ARGV: return ARGV[ARGV.index("--" + name) + 1]
    return default


FRAMES = 120
T0, T1 = 1.0, 12.2                       # tramo de la línea de tiempo (igual que en app.js)
ASPECT = 1104 / 1320                     # alto / ancho del lienzo del hero
WIDTH = int(_arg("width", 1320))
SAMPLES = int(_arg("samples", 64))
WEDGE = (-.40, .40)                      # ángulos del trozo (hacia la derecha de la cámara)
rnd = random.Random(7)


# ------------------------------------------------------------------ utilidades
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def lerp(a, b, t): return a + (b - a) * t
def smooth(x): x = clamp(x); return x * x * (3 - 2 * x)
def ease(x): x = clamp(x); return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def seg(p, a, b): return clamp((p - a) / (b - a))
def n3(x, y, z): return noise.noise(Vector((x, y, z)))          # -1..1 aprox.
def t_of(f): return T0 + (f - 1) / (FRAMES - 1) * (T1 - T0)


def lift(t, d, d2):
    """Igual que lift() de app.js; d2 es el retraso de la bajada (las de arriba bajan al final)."""
    if t < 1.8 or t > 6.4: return 0.0
    if t < 4.6: return ease((t - 1.8 - d) / 1.4)
    return 1 - ease((t - 4.6 - d2) / 1.3)


def slice_v(t):
    if t < 7.2 or t > 11.7: return 0.0
    if t < 8.6: return ease((t - 7.2) / 1.4)
    if t < 10.1: return 1.0
    return 1 - ease((t - 10.1) / 1.5)


def reset_scene():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
                 bpy.data.curves, bpy.data.actions, bpy.data.node_groups):
        for b in list(coll):
            try: coll.remove(b)
            except Exception: pass
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)


def collection(name):
    c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c); return c


def make_mesh(name, verts, faces, coll, smooth_shade=True, recalc=False, attrs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    if recalc:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.validate(); me.update()
    for p in me.polygons: p.use_smooth = smooth_shade
    for k, vals in (attrs or {}).items():
        a = me.attributes.new(k, 'FLOAT', 'POINT'); a.data.foreach_set('value', vals)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    return ob


def grid_faces(nu, nv):
    """Caras de una malla (nu+1)x(nv+1) recorrida por filas de nv+1."""
    f = []
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j; f.append((a, a + 1, a + nv + 2, a + nv + 1))
    return f


def add_mod(ob, kind, **kw):
    m = ob.modifiers.new(kind.title(), kind)
    for k, v in kw.items(): setattr(m, k, v)
    return m


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


# ------------------------------------------------------------------ materiales
class NB:
    """Constructor mínimo de nodos de sombreado."""
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name); self.mat.use_nodes = True
        self.nt = self.mat.node_tree; self.nt.nodes.clear()
        self.out = self.nt.nodes.new('ShaderNodeOutputMaterial'); self.out.location = (900, 0)
        self._x = -1200

    def node(self, typ, **props):
        n = self.nt.nodes.new(typ); n.location = (self._x, rnd.uniform(-500, 500)); self._x += 60
        for k, v in props.items(): setattr(n, k, v)
        return n

    @staticmethod
    def sock(sockets, key, kind=None):
        if isinstance(key, int): return sockets[key]
        for s in sockets:
            if s.identifier == key: return s
        for s in sockets:
            if s.name == key and s.enabled and (kind is None or s.type == kind): return s
        for s in sockets:
            if s.name == key: return s
        raise KeyError(key)

    def put(self, node, key, val, kind=None):
        s = self.sock(node.inputs, key, kind)
        if hasattr(val, "is_output") or isinstance(val, bpy.types.NodeSocket): self.nt.links.new(val, s)
        else: s.default_value = val
        return s

    def o(self, node, key=0, kind=None): return self.sock(node.outputs, key, kind)

    def coord(self, kind='Object'): return self.o(self.node('ShaderNodeTexCoord'), kind)

    def attr(self, name): return self.o(self.node('ShaderNodeAttribute', attribute_name=name), 'Fac')

    def rand_offset(self, vec, k=17.0):
        info = self.node('ShaderNodeObjectInfo'); r = self.o(info, 'Random')
        c = self.node('ShaderNodeCombineXYZ')
        for i, m in enumerate((k, k * .61, k * .37)): self.put(c, i, self.math('MULTIPLY', r, m))
        return self.vmath('ADD', vec, self.o(c, 0))

    def math(self, op, a, b=0.0, clamp_=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp_)
        self.put(n, 0, a); self.put(n, 1, b); return self.o(n, 0)

    def vmath(self, op, a, b=None, out='Vector'):
        n = self.node('ShaderNodeVectorMath', operation=op)
        self.put(n, 0, a)
        if b is not None: self.put(n, 1, b)
        return self.o(n, out)

    def mrange(self, v, a, b, c=0.0, d=1.0):
        n = self.node('ShaderNodeMapRange', clamp=True)
        self.put(n, 'Value', v, 'VALUE'); self.put(n, 'From Min', a, 'VALUE'); self.put(n, 'From Max', b, 'VALUE')
        self.put(n, 'To Min', c, 'VALUE'); self.put(n, 'To Max', d, 'VALUE')
        return self.o(n, 'Result')

    def noise(self, vec, scale, detail=4.0, rough=.55, distort=0.0):
        n = self.node('ShaderNodeTexNoise', noise_dimensions='3D')
        self.put(n, 'Vector', vec); self.put(n, 'Scale', scale); self.put(n, 'Detail', detail)
        self.put(n, 'Roughness', rough); self.put(n, 'Distortion', distort)
        return self.o(n, 'Fac')

    def voronoi(self, vec, scale, rand=1.0, out='Distance'):
        n = self.node('ShaderNodeTexVoronoi'); self.put(n, 'Vector', vec); self.put(n, 'Scale', scale)
        self.put(n, 'Randomness', rand); return self.o(n, out)

    def ramp(self, fac, stops):
        n = self.node('ShaderNodeValToRGB'); self.put(n, 'Fac', fac)
        el = n.color_ramp.elements
        while len(el) < len(stops): el.new(0.5)
        for e, (pos, col) in zip(el, stops):
            e.position = pos; e.color = (*col, 1.0) if len(col) == 3 else col
        return self.o(n, 'Color')

    def mix(self, fac, a, b):
        n = self.node('ShaderNodeMix', data_type='RGBA')
        self.put(n, 'Factor_Float', fac); self.put(n, 'A_Color', a); self.put(n, 'B_Color', b)
        return self.o(n, 'Result_Color')

    def bump(self, h, strength, dist=0.01, normal=None):
        n = self.node('ShaderNodeBump'); self.put(n, 'Height', h); self.put(n, 'Strength', strength)
        self.put(n, 'Distance', dist)
        if normal is not None: self.put(n, 'Normal', normal)
        return self.o(n, 'Normal')

    def principled(self, **inp):
        n = self.node('ShaderNodeBsdfPrincipled')
        names = {'color': 'Base Color', 'rough': 'Roughness', 'normal': 'Normal', 'sss': 'Subsurface Weight',
                 'sss_radius': 'Subsurface Radius', 'sss_scale': 'Subsurface Scale', 'coat': 'Coat Weight',
                 'coat_rough': 'Coat Roughness', 'spec': 'Specular IOR Level', 'sheen': 'Sheen Weight',
                 'sheen_tint': 'Sheen Tint', 'ior': 'IOR'}
        for k, v in inp.items(): self.put(n, names[k], v)
        self.nt.links.new(self.o(n, 'BSDF'), self.out.inputs['Surface'])
        return n


def mat_dough():
    """Masa napolitana: borde dorado con manchas de horno a leña, harina abajo."""
    m = NB("Masa"); tc = m.coord()
    n1 = m.noise(tc, 3.5, 6, .6); n2 = m.noise(tc, 16, 10, .65)
    sep = m.node('ShaderNodeSeparateXYZ'); m.nt.links.new(tc, sep.inputs[0]); z = m.o(sep, 'Z')
    hz = m.mrange(z, .06, .135)
    bub = m.attr("bub")
    t = m.math('ADD', m.math('MULTIPLY', n1, .45), m.math('MULTIPLY', hz, .55))
    t = m.math('ADD', t, m.math('MULTIPLY', bub, .35))
    t = m.math('ADD', t, m.math('MULTIPLY', m.math('SUBTRACT', n2, .5), .30), True)
    col = m.ramp(t, [(0.0, (.88, .74, .52)), (.32, (.84, .64, .38)), (.58, (.74, .48, .22)),
                     (.82, (.56, .31, .11)), (1.0, (.30, .14, .05))])
    # manchas de horno a leña (leopardo) en lo alto del borde
    sp = m.math('SUBTRACT', 1.0, m.mrange(m.voronoi(tc, 10), .0, .16))
    mask = m.mrange(m.noise(tc, 2.4, 3), .50, .60)
    char = m.math('MULTIPLY', m.math('MULTIPLY', sp, mask), m.mrange(z, .055, .095), True)
    col = m.mix(m.math('MULTIPLY', char, .92), col, (.07, .035, .015, 1))
    flour = m.math('MULTIPLY', m.mrange(z, .03, .0), m.mrange(m.noise(tc, 30, 3), .4, .7))
    col = m.mix(flour, col, (.90, .85, .76, 1))
    pores = m.math('SUBTRACT', 1.0, m.mrange(m.voronoi(tc, 70), 0, .25))
    h = m.math('ADD', m.math('MULTIPLY', n2, .6), m.math('MULTIPLY', pores, -.25))
    m.principled(color=col, rough=m.mrange(n1, .3, .7, .55, .80), normal=m.bump(h, .3, .015),
                 sss=.12, sss_radius=(1.0, .65, .35), sss_scale=.02, spec=.35)
    return m.mat


def mat_crumb():
    m = NB("Miga"); tc = m.coord()
    holes = m.mrange(m.voronoi(tc, 38, 1.0), .0, .32)
    big = m.mrange(m.voronoi(tc, 12, 1.0), .0, .22)
    h = m.math('MULTIPLY', holes, big)
    col = m.ramp(h, [(0, (.50, .36, .20)), (.35, (.86, .74, .55)), (1, (.93, .85, .68))])
    m.principled(color=col, rough=.85, normal=m.bump(h, .6, .01), sss=.15, sss_radius=(1, .7, .4), sss_scale=.02)
    return m.mat


def mat_sauce():
    m = NB("Salsa"); tc = m.coord(); n = m.noise(tc, 14, 8, .6); chunk = m.noise(tc, 60, 6, .7)
    col = m.ramp(m.math('ADD', m.math('MULTIPLY', n, .7), m.math('MULTIPLY', chunk, .3)),
                 [(.25, (.15, .012, .005)), (.5, (.27, .03, .01)), (.75, (.40, .07, .018))])
    m.principled(color=col, rough=m.mrange(chunk, .3, .7, .22, .45), normal=m.bump(chunk, .5, .01), sss=.25,
                 sss_radius=(1, .25, .1), sss_scale=.02, coat=.25, coat_rough=.15)
    return m.mat


def mat_cheese():
    """Mozzarella fundida: crema tibia, dorada y tostada en las burbujas, con brillo de aceite."""
    m = NB("Mozzarella"); tc = m.coord(); n = m.noise(tc, 9, 5, .6)
    f = m.math('ADD', m.noise(tc, 55, 4), m.math('MULTIPLY', m.mrange(m.voronoi(tc, 26), 0, .35), .8))
    br = m.attr("brown")
    # burbujas: celdas de Voronoi, más tostadas en el centro, solo donde el ruido lo permite
    cell = m.math('SUBTRACT', 1.0, m.mrange(m.voronoi(tc, 13), .0, .30))
    small = m.math('SUBTRACT', 1.0, m.mrange(m.voronoi(tc, 34), .0, .22))
    blis = m.math('ADD', m.math('MULTIPLY', cell, m.mrange(m.noise(tc, 3.0, 3), .42, .62)),
                  m.math('MULTIPLY', small, m.mrange(m.noise(tc, 5.0, 3), .50, .66)))
    t = m.math('ADD', m.math('MULTIPLY', br, .8), m.math('MULTIPLY', blis, 1.1))
    t = m.math('ADD', t, m.math('MULTIPLY', m.math('SUBTRACT', n, .5), .5), True)
    col = m.ramp(t, [(0, (.78, .58, .28)), (.22, (.76, .50, .19)), (.45, (.64, .32, .08)),
                     (.70, (.42, .17, .04)), (1, (.14, .055, .02))])
    oil = m.mrange(m.noise(tc, 4, 3), .45, .7)
    col = m.mix(m.math('MULTIPLY', oil, .55), col, (.86, .40, .08, 1))
    # donde el queso se adelgaza toma el color de la salsa
    col = m.mix(m.mrange(m.attr("cov"), .25, .85, .85, 0), col, (.55, .16, .04, 1))
    grease = m.math('MULTIPLY', m.attr("grease"), m.mrange(m.noise(tc, 18, 4), .35, .6, .55, 1.0))
    col = m.mix(m.math('MULTIPLY', grease, .75), col, (.66, .20, .03, 1))
    m.principled(color=col, rough=m.mrange(m.math('ADD', oil, grease, True), 0, 1, .42, .16), normal=m.bump(m.math('ADD', f, m.math('MULTIPLY', blis, .8)), .45, .012),
                 sss=.35, sss_radius=(1, .75, .45), sss_scale=.02, coat=.2, coat_rough=.15, spec=.5)
    return m.mat


def mat_pepperoni():
    """Pepperoni curado: grasa moteada, borde crocante casi negro y aceite brillante dentro de la copa."""
    m = NB("Pepperoni"); v = m.rand_offset(m.coord())
    fat = m.math('SUBTRACT', 1.0, m.mrange(m.voronoi(v, 70, 1.0), .06, .15))
    fat = m.math('MULTIPLY', fat, m.mrange(m.noise(v, 40, 2), .30, .50, .4, 1.0))
    n = m.noise(v, 22, 6, .6)
    col = m.ramp(n, [(.3, (.30, .028, .014)), (.55, (.44, .05, .022)), (.8, (.56, .09, .035))])
    col = m.mix(m.math('MULTIPLY', fat, .7), col, (.66, .34, .24, 1))
    cup = m.attr("cup")
    col = m.mix(m.math('MULTIPLY', cup, .2), col, (.60, .14, .03, 1))
    col = m.mix(m.math('MULTIPLY', m.attr("edge"), .9), col, (.07, .018, .008, 1))
    m.principled(color=col, rough=m.mrange(cup, 0, 1, .55, .34), sss=.12, sss_radius=(1, .2, .1),
                 sss_scale=.008, coat=m.mrange(cup, 0, 1, 0, .35), coat_rough=.2, spec=.35,
                 normal=m.bump(m.math('ADD', m.math('MULTIPLY', fat, .5), n), .3, .006))
    return m.mat


def mat_basil():
    m = NB("Albahaca"); v = m.rand_offset(m.coord()); n = m.noise(v, 30, 5)
    col = m.ramp(n, [(.3, (.028, .10, .018)), (.75, (.05, .16, .03))])
    col = m.mix(m.math('MULTIPLY', m.attr("vein"), .7), col, (.10, .26, .06, 1))
    col = m.mix(m.math('MULTIPLY', m.attr("edge"), .8), col, (.07, .06, .02, 1))
    m.principled(color=col, rough=.36, sss=.3, sss_radius=(.35, 1, .25), sss_scale=.008, sheen=.2,
                 coat=.15, normal=m.bump(m.math('ADD', m.math('MULTIPLY', m.attr("vein"), -.6), n), .25, .003))
    return m.mat


def mat_tomato():
    m = NB("Tomate"); v = m.rand_offset(m.coord()); n = m.noise(v, 6, 4)
    col = m.ramp(n, [(.3, (.50, .025, .010)), (.7, (.70, .06, .018))])
    m.principled(color=col, rough=.18, sss=.35, sss_radius=(1, .2, .1), sss_scale=.02, coat=.7,
                 coat_rough=.06, spec=.5, normal=m.bump(m.noise(v, 40, 3), .05, .002))
    return m.mat


def mat_stem():
    m = NB("Tallo"); v = m.rand_offset(m.coord()); n = m.noise(v, 30, 4)
    col = m.ramp(n, [(.3, (.06, .11, .03)), (.7, (.13, .19, .06))])
    m.principled(color=col, rough=.6, sss=.2, sss_radius=(.4, 1, .3), sss_scale=.005,
                 normal=m.bump(m.noise(v, 90, 3), .3, .002))
    return m.mat


# ------------------------------------------------------------------ pizza
def build_dough(coll, mat, crumb, t0, t1, name):
    prof = []                                     # (r, z, nr, nz) perfil + normal en el plano
    for i in range(1, 34): prof.append((0.835 * i / 34, .040, 0, 1))
    a, c_r, c_z, bt, bb = .092, .925, .048, .088, .048
    for i in range(53):
        ph = math.pi - (math.pi * 1.5) * i / 52       # de 180° a -90°
        b = bt if math.sin(ph) > 0 else bb
        nrm = Vector((math.cos(ph) / a, math.sin(ph) / b)).normalized()
        prof.append((c_r + a * math.cos(ph), c_z + b * math.sin(ph), nrm.x, nrm.y))
    for i in range(1, 14): prof.append((.925 * (1 - i / 14), 0.0, 0, -1))
    nseg = max(10, int(round(360 * (t1 - t0) / (2 * math.pi))))
    verts = [(0, 0, .040)]; bubs = [0.0]
    rim0, rim1 = 33, 33 + 53
    for k, (r, z, nr, nz) in enumerate(prof):
        for j in range(nseg + 1):
            th = t0 + (t1 - t0) * j / nseg; ct, st = math.cos(th), math.sin(th)
            w = 1 + .022 * n3(ct * 1.4, st * 1.4, 3.1) + .009 * n3(ct * 4.5, st * 4.5, 8.2)
            rr = r * w; zz = z
            bub = 0.0
            if rim0 <= k < rim1 and z > c_z * .7:
                zz = c_z + (z - c_z) * (1 + .22 * n3(ct * 2.1, st * 2.1, 7.7))
            p = Vector((rr * ct, rr * st, zz))
            if rim0 <= k < rim1 + 4:
                big = max(0.0, n3(p.x * 5.5, p.y * 5.5, p.z * 5.5 + 2) - .30) * .07
                small = n3(p.x * 13, p.y * 13, p.z * 13) * .008 + n3(p.x * 32, p.y * 32, p.z * 32) * .0025
                bub = clamp(big / .035)
                off = (big + small) * clamp(nz * 1.3 + .4)
                p += Vector((nr * ct, nr * st, nz)) * off
            elif k < rim0:
                p.z += n3(p.x * 9, p.y * 9, 1) * .002
            verts.append(tuple(p)); bubs.append(bub)
    verts.append((0, 0, 0)); bubs.append(0.0)
    W = nseg + 1; nk = len(prof); last = len(verts) - 1
    faces = [(0, 1 + j, 2 + j) for j in range(nseg)]
    for k in range(nk - 1):
        a0, b0 = 1 + k * W, 1 + (k + 1) * W
        for j in range(nseg): faces.append((a0 + j, b0 + j, b0 + j + 1, a0 + j + 1))
    base = 1 + (nk - 1) * W
    for j in range(nseg): faces.append((last, base + j + 1, base + j))
    ncaps = len(faces)
    for j in (0, nseg): faces.append(tuple([0] + [1 + k * W + j for k in range(nk)] + [last]))
    ob = make_mesh(name, verts, faces, coll, attrs={"bub": bubs})
    ob.data.materials.append(mat); ob.data.materials.append(crumb)
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    caps = [bm.faces[ncaps], bm.faces[ncaps + 1]]
    for f in caps: f.material_index = 1; f.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=caps)
    bm.to_mesh(ob.data); bm.free()
    return ob


def polar_range(nr, t0, t1, fn):
    """Sector de disco entre los ángulos t0 y t1. Normales hacia +Z."""
    nseg = max(10, int(round(260 * (t1 - t0) / (2 * math.pi)))); W = nseg + 1
    verts = [fn(0.0, (t0 + t1) / 2)]
    for i in range(1, nr + 1):
        for j in range(W): verts.append(fn(i / nr, t0 + (t1 - t0) * j / nseg))
    faces = [(0, 1 + j, 2 + j) for j in range(nseg)]
    for i in range(1, nr):
        a, b = 1 + (i - 1) * W, 1 + i * W
        for j in range(nseg): faces.append((a + j, b + j, b + j + 1, a + j + 1))
    return verts, faces


def build_sauce(coll, mat, t0, t1, name):
    def fn(rn, th):
        ct, st = math.cos(th), math.sin(th)
        r = rn * .865 * (1 + .025 * n3(ct * 2, st * 2, 5))
        z = .0435 + .0015 * n3(r * ct * 12, r * st * 12, 2) - .003 * smooth(seg(rn, .9, 1))
        return (r * ct, r * st, z)
    v, f = polar_range(40, t0, t1, fn)
    ob = make_mesh(name, v, f, coll); ob.data.materials.append(mat); return ob


CHEESE_R = .80


def cheese_cover(x, y):
    """0 donde se ve la salsa, 1 donde hay mozzarella."""
    m = n3(x * 3.0, y * 3.0, 7.7) + .5 * n3(x * 8, y * 8, 1.1)
    return smooth(seg(m, -.62, -.36))


def cheese_surface(x, y):
    blis = max(0.0, n3(x * 4.6 + 3, y * 4.6, .5) - .05) + max(0.0, n3(x * 11, y * 11, 3.3) - .2) * .8 \
        + max(0.0, n3(x * 24, y * 24, 9.1) - .3) * .6
    bub = n3(x * 9, y * 9, 2.2) * .005 + n3(x * 26, y * 26, 6) * .002
    return blis, .0545 + bub + blis * .014


def build_cheese(coll, mat, t0, t1, name, peps=()):
    browns, covs, greases = [], [], []
    def fn(rn, th):
        ct, st = math.cos(th), math.sin(th)
        R = CHEESE_R * (1 + .055 * n3(ct * 2.2, st * 2.2, 1.3) + .03 * n3(ct * 7, st * 7, 4.4))
        r = rn * R; x, y = r * ct, r * st
        blis, z = cheese_surface(x, y)
        z -= .006 * smooth(seg(rn, .82, 1))
        z = lerp(.0385, z, cheese_cover(x, y))         # bajo la salsa donde no hay queso
        browns.append(clamp(blis * 1.7 + .4 * smooth(seg(rn, .86, 1))))
        covs.append(cheese_cover(x, y))
        g = 0.0
        for px, py, pr in peps:                         # la grasa del pepperoni se derrama alrededor
            d = math.hypot(x - px, y - py) / pr
            if d < 1.9: g = max(g, (1 - smooth(seg(d, .8, 1.8 + .3 * n3(x * 14, y * 14, px)))))
        greases.append(g)
        return (x, y, z)
    v, f = polar_range(90, t0, t1, fn)
    ob = make_mesh(name, v, f, coll, attrs={"brown": browns, "cov": covs, "grease": greases}); ob.data.materials.append(mat)
    add_mod(ob, 'SOLIDIFY', thickness=.009, offset=-1)
    add_mod(ob, 'SUBSURF', levels=0, render_levels=1)
    return ob


# ------------------------------------------------------------------ ingredientes
def polar_grid(nr, ns, fn):
    """Disco: fn(rn 0..1, th) -> (x,y,z). Normales hacia +Z."""
    verts = [fn(0.0, 0.0)]
    for i in range(1, nr + 1):
        for j in range(ns): verts.append(fn(i / nr, 2 * math.pi * j / ns))
    faces = [(0, 1 + j, 1 + (j + 1) % ns) for j in range(ns)]
    for i in range(1, nr):
        a, b = 1 + (i - 1) * ns, 1 + i * ns
        for j in range(ns):
            j2 = (j + 1) % ns; faces.append((a + j, b + j, b + j2, a + j2))
    return verts, faces


def build_pepperoni(coll, mat, s, seed):
    """Rodaja de pepperoni que se curvó en el horno: copa con el borde levantado y tostado."""
    R = .118 * s; cupk = rnd.uniform(.6, 1.0); tilt = rnd.uniform(0, 6.28)
    edges, cups = [], []
    def fn(rn, th):
        ct, st = math.cos(th), math.sin(th)
        r = rn * R * (1 + .05 * n3(ct * 2.5, st * 2.5, seed) + .02 * n3(ct * 9, st * 9, seed + 1))
        z = .055 * s * cupk * rn ** 2.0 * (1 + .4 * math.cos(th - tilt)) \
            + .0025 * s * n3(r * ct * 30, r * st * 30, seed)
        edges.append(smooth(seg(rn, .80 + .07 * n3(ct * 5, st * 5, seed + 2), 1)))
        cups.append(1 - smooth(seg(rn, .45, .82)))
        return (r * ct, r * st, z)
    v, f = polar_grid(18, 60, fn)
    ob = make_mesh("Pepperoni", v, f, coll, attrs={"edge": edges, "cup": cups}); ob.data.materials.append(mat)
    add_mod(ob, 'SOLIDIFY', thickness=.0075 * s, offset=-.3)
    add_mod(ob, 'SUBSURF', levels=0, render_levels=2)
    return ob, R


def build_basil(coll, mat, s, seed):
    L, W = .17 * s, .095 * s; nu, nt = 16, 30
    verts, veins, edges = [], [], []
    for i in range(nt + 1):
        t = i / nt; w = W / 2 * math.sin(math.pi * t ** .72) * (1 - .15 * t)
        for j in range(nu + 1):
            u = -1 + 2 * j / nu; x = t * L - L * .45; y = u * w
            z = .02 * s * abs(u) ** 1.6 * (w / (W / 2) + .2) + .012 * s * math.sin(math.pi * t) \
                + .0025 * s * n3(x * 60, y * 60, seed)
            verts.append((x, y, z + .004 * s))
            mid = math.exp(-abs(u) * w / (.0018 * s + 1e-6))
            sv = (t * 7 - abs(u) * 1.5) % 1.0; d = min(sv, 1 - sv)
            lat = math.exp(-d / .05) * (1 - abs(u)) * .7 * (t > .08)
            veins.append(clamp(max(mid, lat))); edges.append(clamp(abs(u) ** 6 + (t > .93) * .5))
    faces = []
    for i in range(nt):
        for j in range(nu):
            a = i * (nu + 1) + j; faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    ob = make_mesh("Albahaca", verts, faces, coll, attrs={"vein": veins, "edge": edges})
    ob.data.materials.append(mat)
    add_mod(ob, 'SOLIDIFY', thickness=.0028 * s, offset=0)
    add_mod(ob, 'SUBSURF', levels=0, render_levels=1); return ob


def build_tomato(coll, mat, stem_mat, r, loc):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=loc)
    ob = bpy.context.active_object; ob.name = "Tomate"; ob.scale = (1, 1, .9)
    for c in ob.users_collection: c.objects.unlink(ob)
    coll.objects.link(ob); ob.data.materials.append(mat)
    for p in ob.data.polygons: p.use_smooth = True
    # cáliz: estrella fina sobre el tomate
    verts = [(0, 0, 0)]; n = 10
    for k in range(n):
        a = 2 * math.pi * k / n; rr = r * (.62 if k % 2 == 0 else .16)
        verts.append((rr * math.cos(a), rr * math.sin(a), -.25 * r * (rr / r) ** 2))
    faces = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    cal = make_mesh("Caliz", verts, faces, coll); cal.data.materials.append(stem_mat)
    cal.location = Vector(loc) + Vector((0, 0, r * .9 * .97)); cal.rotation_euler = (0, 0, rnd.uniform(0, 6))
    add_mod(cal, 'SOLIDIFY', thickness=.004, offset=0)
    add_mod(cal, 'SUBSURF', levels=1, render_levels=2)
    return ob, cal


def build_vine(coll, mat, pts, rad):
    """Tallo como curva con grosor."""
    cu = bpy.data.curves.new("Tallo", 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = rad; cu.bevel_resolution = 3; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new("Tallo", cu); coll.objects.link(ob); cu.materials.append(mat)
    return ob


# ------------------------------------------------------------------ distribución
def in_wedge(th):
    th = math.atan2(math.sin(th), math.cos(th))
    return WEDGE[0] < th < WEDGE[1]


def cut_dist(x, y):
    """Distancia del punto a las dos líneas de corte del trozo."""
    r = math.hypot(x, y); th = math.atan2(y, x)
    d = 9.0
    for c in WEDGE:
        along = r * math.cos(th - c)
        d = min(d, abs(r * math.sin(th - c)) if along > 0 else r)
    return d


def place_toppings():
    """Pepperoni repartido (alguno se monta un poco) y la albahaca encima, sin cruzar los cortes del trozo."""
    placed = []
    for k, count, rad, gap in (("pep", 24, .12, .80), ("bas", 8, .075, .70)):
        n = 0
        for _ in range(20000):
            if n == count: break
            a = rnd.uniform(0, 2 * math.pi); r = math.sqrt(rnd.uniform(0, 1)) * (.71 - rad * .3)
            x, y = r * math.cos(a), r * math.sin(a)
            if cut_dist(x, y) < rad * .98: continue
            if all(math.hypot(x - q['x'], y - q['y']) > (rad + q['rad']) * (gap if q['k'] == k else .45) for q in placed):
                placed.append(dict(k=k, x=x, y=y, rad=rad)); n += 1
    return placed


# ------------------------------------------------------------------ escena
def build():
    reset_scene()
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, FRAMES
    sc.render.fps = 24
    pizza = collection("Pizza"); tops = collection("Ingredientes"); env = collection("Escenario")
    props = collection("Mesa")

    M = dict(dough=mat_dough(), crumb=mat_crumb(), sauce=mat_sauce(), cheese=mat_cheese(), pep=mat_pepperoni(),
             basil=mat_basil(), tomato=mat_tomato(), stem=mat_stem())

    # el trozo (derecha de la cámara) y el resto de la pizza
    t0, t1 = WEDGE
    mid = (t0 + t1) / 2; radial = Vector((math.cos(mid), math.sin(mid), 0))
    pivot = radial * .5 + Vector((0, 0, .04))
    porcion = bpy.data.objects.new("Porcion", None); porcion.location = pivot; pizza.objects.link(porcion)

    def to_slice(ob):
        ob.parent = porcion; ob.matrix_parent_inverse = Matrix.Translation(-pivot)

    placed = place_toppings()
    peps = [(q['x'], q['y'], q['rad']) for q in placed if q['k'] == "pep"]
    for part in (build_dough(pizza, M['dough'], M['crumb'], t0, t1, "Masa trozo"),
                 build_sauce(pizza, M['sauce'], t0, t1, "Salsa trozo"),
                 build_cheese(pizza, M['cheese'], t0, t1, "Mozzarella trozo", peps)):
        to_slice(part)
    build_dough(pizza, M['dough'], M['crumb'], t1, t0 + 2 * math.pi, "Masa")
    build_sauce(pizza, M['sauce'], t1, t0 + 2 * math.pi, "Salsa")
    build_cheese(pizza, M['cheese'], t1, t0 + 2 * math.pi, "Mozzarella", peps)

    # ingredientes, apilados en el orden en que se colocan
    items = []
    for i, q in enumerate(placed):
        if q['k'] == "pep":
            ob, _ = build_pepperoni(tops, M['pep'], rnd.uniform(.92, 1.08), i); ob.name = f"pepperoni_{i:02d}"
        else:
            ob = build_basil(tops, M['basil'], rnd.uniform(1.25, 1.6), i); ob.name = f"albahaca_{i:02d}"
        under = sum(1 for o in items if math.hypot(q['x'] - o['p0'].x, q['y'] - o['p0'].y) < (q['rad'] + o['rad']) * .85)
        z = cheese_surface(q['x'], q['y'])[1] - .004 + .016 * under + (.006 if q['k'] == "bas" else 0)
        rot0 = Euler((rnd.uniform(-.05, .05), rnd.uniform(-.05, .05), rnd.uniform(0, 2 * math.pi)))
        ob.location = (q['x'], q['y'], z); ob.rotation_euler = rot0
        items.append(dict(ob=ob, p0=Vector((q['x'], q['y'], z)), rot0=rot0, rad=q['rad'], k=q['k'],
                          slice=in_wedge(math.atan2(q['y'], q['x']))))
    # los de arriba suben primero, más alto, y bajan al final: nunca se cruzan con los de abajo
    order = sorted(items, key=lambda it: it['p0'].z + rnd.uniform(0, .001))
    ds = sorted((rnd.uniform(0, .45) for _ in items), reverse=True)
    Ls = sorted(rnd.uniform(.11, .30) for _ in items)
    for it, d, L in zip(order, ds, Ls):
        x, y = it['p0'].x, it['p0'].y
        it.update(d=d, d2=.45 - d, L=L + (.04 if it['k'] == "bas" else 0),
                  dx=Vector((x * .07 + rnd.uniform(-.02, .02), y * .04, 0)),
                  rot=Vector((rnd.uniform(-.14, .14), rnd.uniform(-.14, .14), rnd.uniform(-.13, .13))))
        if it['slice']: to_slice(it['ob'])

    # mesa: albahaca a la izquierda, tomates cherry en rama a la derecha (en la mesa, quietos)
    for (x, y, a, s) in ((-.92, -.70, 2.2, 2.1), (-.70, -.92, 2.9, 1.8), (-1.08, -.92, 1.5, 1.6)):
        b = build_basil(props, M['basil'], s, int(x * 100)); b.location = (x, y, 0); b.rotation_euler = (0, 0, a)
    tom = [(.86, -.84, .085), (1.02, -.72, .078), (.98, -.94, .072)]
    for x, y, r in tom: build_tomato(props, M['tomato'], M['stem'], r, (x, y, r * .9))
    build_vine(props, M['stem'], [(.70, -.62, .20), (.82, -.70, .22), (.93, -.78, .20), (1.06, -.75, .17)], .009)
    for x, y, r in tom:
        build_vine(props, M['stem'], [(x, y, r * 1.8), (x + .01, y + .02, r * 2.05), (lerp(x, .93, .6), lerp(y, -.78, .6), .205)], .005)

    # suelo invisible que solo recibe sombras
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    floor = bpy.context.active_object; floor.name = "Sombras"
    for c in floor.users_collection: c.objects.unlink(floor)
    env.objects.link(floor); floor.is_shadow_catcher = True

    # luces: ventana cálida arriba a la izquierda, contraluz y un relleno suave
    def area(name, loc, target, energy, color, size, size_y=None, spread=180):
        ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.color = color
        ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size_y or size; ld.spread = math.radians(spread)
        ob = bpy.data.objects.new(name, ld); ob.location = loc; env.objects.link(ob); look_at(ob, target)
        return ob
    area("Luz principal", (-2.8, .4, 4.0), (0, 0, 0), 50, (1.0, .86, .70), 2.8, 1.8, 70)
    area("Contraluz", (1.4, 4.0, 2.2), (0, 0, .2), 55, (1.0, .72, .45), 3.0, 1.0, 80)
    area("Relleno", (2.6, -4.0, 2.4), (0, 0, .1), 14, (.90, .92, 1.0), 4.0, 2.0)

    w = sc.world or bpy.data.worlds.new("Mundo"); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.05, .038, .03, 1); bg.inputs[1].default_value = 1.0

    # cámara fija, a ~48° como la foto de la carta; el desplazamiento deja aire arriba para lo que sube
    cd = bpy.data.cameras.new("Camara"); cd.lens = 50; cd.sensor_width = 36; cd.sensor_fit = 'HORIZONTAL'
    cam = bpy.data.objects.new("Camara", cd); env.objects.link(cam); sc.camera = cam
    el, D = math.radians(48), 4.15
    target = Vector((.04, 0, .05))
    cam.location = target + D * Vector((0, -math.cos(el), math.sin(el))); look_at(cam, target)
    cd.shift_y = .01
    cd.dof.use_dof = True; cd.dof.aperture_fstop = 5.6; cd.dof.focus_distance = D

    # ---------------------------------------------------------- animación
    prefs = bpy.context.preferences.edit
    old_interp = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = 'LINEAR'
    try:
        for f in range(1, FRAMES + 1):
            t = t_of(f)
            for it in items:
                u = lift(t, it['d'], it['d2'])
                ob = it['ob']
                ob.location = it['p0'] + it['dx'] * u + Vector((0, 0, it['L'] * u))
                r0 = it['rot0']
                ob.rotation_euler = (r0.x + it['rot'].x * u, r0.y + it['rot'].y * u, r0.z + it['rot'].z * u)
                ob.keyframe_insert("location", frame=f); ob.keyframe_insert("rotation_euler", frame=f)
            v = slice_v(t)
            porcion.location = pivot + radial * .17 * v + Vector((0, 0, .075 * v))
            porcion.rotation_euler = (0, -.03 * v, .03 * v)
            porcion.keyframe_insert("location", frame=f); porcion.keyframe_insert("rotation_euler", frame=f)
    finally:
        prefs.keyframe_new_interpolation_type = old_interp

    setup_render(sc)
    sc.frame_set(1)
    return sc


def setup_render(sc):
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    try:
        cp = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                cp.compute_device_type = kind; cp.get_devices()
                if any(d.type == kind for d in cp.devices):
                    for d in cp.devices: d.use = d.type in (kind,)
                    cy.device = 'GPU'; break
            except TypeError:
                continue
    except Exception as e:
        print("GPU no disponible:", e)
    cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .015
    cy.use_denoising = True
    try: cy.denoiser = 'OPENIMAGEDENOISE'
    except TypeError: pass
    cy.max_bounces = 8; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 4
    cy.transparent_max_bounces = 8
    cy.caustics_reflective = False; cy.caustics_refractive = False
    cy.sample_clamp_indirect = 6.0
    r = sc.render
    r.resolution_x = WIDTH; r.resolution_y = round(WIDTH * ASPECT); r.resolution_percentage = 100
    r.film_transparent = True
    r.use_persistent_data = True
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '8'
    r.filepath = os.path.join(ROOT, "render", "frame_")
    # Khronos PBR Neutral mantiene los colores reales (AgX lavaba el dorado del queso)
    try: sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError: sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = -0.65


if __name__ == "__main__" or "PIZZA_OPTS" in globals():
    build()
    if "--render" in ARGV or OPTS.get("save"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "pizza_hero.blend"), copy=True)
    if "--render" in ARGV:
        fr = _arg("frames", f"1-{FRAMES}"); a, b = (int(x) for x in fr.split("-"))
        sc = bpy.context.scene; sc.frame_start, sc.frame_end = a, b
        bpy.ops.render.render(animation=True)
