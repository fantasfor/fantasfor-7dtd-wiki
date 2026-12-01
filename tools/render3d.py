# Renderizador simples (só numpy) para tirar "fotos" dos modelos 3D do jogo: zumbis e animais.
# Lê a malha (Mesh) e a textura do material de cada SkinnedMeshRenderer/MeshRenderer de um asset bundle (UnityPy),
# desenha em projeção ortográfica com z-buffer, textura e luz simples.
import io
import re

import numpy as np
from PIL import Image

TEX_KEYS = ("_MainTex", "_BaseColorMap", "_BaseMap", "_Albedo", "_AlbedoMap", "_Diffuse", "_Color0")


def parse_obj(text):
    """OBJ exportado pelo UnityPy -> (vértices N×3, uvs M×2, triângulos [(vi, ti)×3])"""
    v, vt, faces = [], [], []
    for line in text.splitlines():
        if line.startswith("v "):
            v.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("vt "):
            vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("f "):
            idx = []
            for p in line.split()[1:4]:
                a = p.split("/")
                idx.append((int(a[0]) - 1, int(a[1]) - 1 if len(a) > 1 and a[1] else int(a[0]) - 1))
            faces.append(idx)
    return np.array(v, np.float32), np.array(vt, np.float32), faces


def material_texture(mat):
    try:
        envs = mat.m_SavedProperties.m_TexEnvs
    except AttributeError:
        return None
    found = {}
    for k, v in envs:
        name = k if isinstance(k, str) else getattr(k, "name", str(k))
        tex = v.m_Texture
        if tex and tex.path_id:
            found[name] = tex
    for key in TEX_KEYS:
        if key in found:
            try:
                return found[key].read().image.convert("RGBA")
            except Exception:
                pass
    # qualquer textura que não seja normal/máscara
    for name, tex in found.items():
        if re.search(r"normal|bump|mask|metal|rough|detail|emiss|occl", name, re.I):
            continue
        try:
            return tex.read().image.convert("RGBA")
        except Exception:
            continue
    return None


def roots(env):
    """{nome do objeto raiz: Transform} de um bundle (cada prefab é uma raiz)"""
    out = {}
    for obj in env.objects:
        if obj.type.name != "Transform":
            continue
        tr = obj.read()
        if tr.m_Father and tr.m_Father.path_id:
            continue
        try:
            out[tr.m_GameObject.read().m_Name] = tr
        except Exception:
            pass
    return out


SKIP_PART = re.compile(r"gore|lod_?[1-9]|_cap\b|cap$|slice|gib|blood|feral|radiated|ragdoll|dismember|headbash|"
                       r"^(left|right)(upper|lower)?(arm|leg|forearm|upleg|hand|foot)|collider|shadow|impostor|imposter", re.I)


def parts_under(root_tr):
    """partes visíveis (malha + textura) da hierarquia de um prefab, sem repetir a mesma malha"""
    parts, seen, stack = [], set(), [root_tr]
    while stack:
        tr = stack.pop()
        try:
            go = tr.m_GameObject.read()
        except Exception:
            continue
        for ch in tr.m_Children:
            try:
                stack.append(ch.read())
            except Exception:
                pass
        if SKIP_PART.search(go.m_Name) or not getattr(go, "m_IsActive", True):
            continue
        comps = getattr(go, "m_Components", None) or getattr(go, "m_Component", [])
        mesh_ptr = None
        rend = None
        for comp in comps:
            c = comp.component if hasattr(comp, "component") else comp
            try:
                tn = c.type.name
            except Exception:
                continue
            if tn == "SkinnedMeshRenderer":
                rend = c.read()
                mesh_ptr = rend.m_Mesh
            elif tn == "MeshRenderer":
                rend = c.read()
            elif tn == "MeshFilter" and mesh_ptr is None:
                mesh_ptr = c.read().m_Mesh
        if not rend or not mesh_ptr or not mesh_ptr.path_id or mesh_ptr.path_id in seen:
            continue
        seen.add(mesh_ptr.path_id)
        try:
            mesh = mesh_ptr.read()
        except Exception:
            continue  # malha em outro pacote que não foi carregado
        if SKIP_PART.search(mesh.m_Name):
            continue
        try:
            v, vt, faces = parse_obj(mesh.export())
        except Exception:
            continue
        if len(v) < 30 or not faces:
            continue
        tex = None
        for m in rend.m_Materials:
            if m and m.path_id:
                try:
                    tex = material_texture(m.read())
                except Exception:
                    tex = None
                if tex:
                    break
        parts.append((v, vt, faces, tex, go.m_Name))
    return parts


def collect_parts(env, skip=re.compile(r"gore|lod1|lod2|lod3|cap|slice|gib|blood|eye_feral|feraleye|radiated|ragdoll|_dm|dismember", re.I)):
    """lista de (vértices, uvs, faces, textura) das partes visíveis no nível de detalhe mais alto"""
    parts = []
    for obj in env.objects:
        if obj.type.name not in ("SkinnedMeshRenderer", "MeshRenderer"):
            continue
        r = obj.read()
        go = r.m_GameObject.read()
        name = go.m_Name
        if not r.m_Enabled if hasattr(r, "m_Enabled") else False:
            continue
        if obj.type.name == "SkinnedMeshRenderer":
            mesh_ptr = r.m_Mesh
        else:
            mf = None
            for comp in go.m_Components if hasattr(go, "m_Components") else go.m_Component:
                c = comp.component if hasattr(comp, "component") else comp
                try:
                    if c.type.name == "MeshFilter":
                        mf = c.read()
                except Exception:
                    pass
            if not mf:
                continue
            mesh_ptr = mf.m_Mesh
        if not mesh_ptr or not mesh_ptr.path_id:
            continue
        mesh = mesh_ptr.read()
        full = name + " " + mesh.m_Name
        # nome do pai (LOD0/LOD1...)
        try:
            parent = go.m_Transform.read().m_Father.read().m_GameObject.read().m_Name
        except Exception:
            parent = ""
        if skip.search(full) or skip.search(parent):
            continue
        try:
            v, vt, faces = parse_obj(mesh.export())
        except Exception:
            continue
        if len(v) < 50 or not faces:
            continue
        tex = None
        for m in r.m_Materials:
            if m and m.path_id:
                try:
                    tex = material_texture(m.read())
                except Exception:
                    tex = None
                if tex:
                    break
        parts.append((v, vt, faces, tex, full))
    return parts


def render(parts, size=512, yaw=25.0, pitch=8.0, crop=None, bg=(0, 0, 0, 0), bust=False, fit_all=False):
    """desenha as partes; yaw/pitch em graus (gira o modelo para dar volume). crop=(y0,y1) em fração da altura.
    bust=True: retrato da cabeça e do tronco (para modelos humanos em pose T). fit_all: enquadra todas as partes"""
    if not parts:
        return None
    # a malha principal (a maior) define o tamanho; peças soltas muito longe (armas no chão etc.) não esticam a foto
    main = np.concatenate([p[0] for p in parts]) if fit_all else max(parts, key=lambda p: len(p[0]))[0]
    lo, hi = main.min(0), main.max(0)
    ext = hi - lo
    if bust and ext[2] > ext[1] * 1.5:
        # modelo exportado com Z para cima (Blender): (x, y, z) -> (x, z, -y)
        parts = [(np.stack([p[0][:, 0], p[0][:, 2], -p[0][:, 1]], 1), *p[1:]) for p in parts]
        main = max(parts, key=lambda p: len(p[0]))[0]
        lo, hi = main.min(0), main.max(0)
    center = (lo + hi) / 2
    if bust:
        h = hi[1] - lo[1]
        top = hi[1]
        bust_lo = np.array([center[0] - h * 0.2, top - h * 0.42, lo[2]], np.float32)
        bust_hi = np.array([center[0] + h * 0.2, top + h * 0.02, hi[2]], np.float32)
        return render_box(parts, size, yaw, pitch, bust_lo, bust_hi, bg)
    return render_box(parts, size, yaw, pitch, lo, hi, bg, crop)


def render_box(parts, size, yaw, pitch, lo, hi, bg, crop=None):
    center = (lo + hi) / 2
    a, b = np.radians(yaw), np.radians(pitch)
    Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]], np.float32)
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]], np.float32)
    R = Rx @ Ry
    proj = [((p[0] - center) @ R.T) for p in parts]
    # enquadramento: a caixa pedida (lo..hi) depois de girada
    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])], np.float32)
    sel = (corners - center) @ R.T
    if crop:
        ys = sel[:, 1]
        y0 = ys.min() + (ys.max() - ys.min()) * crop[0]
        y1 = ys.min() + (ys.max() - ys.min()) * crop[1]
        sel = np.array([[sel[:, 0].min(), y0, 0], [sel[:, 0].max(), y1, 0]], np.float32)
    smin, smax = sel.min(0), sel.max(0)
    span = max(smax[0] - smin[0], smax[1] - smin[1]) * 1.08
    mid = (smin + smax) / 2
    scale = size / span
    W = H = size
    color = np.zeros((H, W, 4), np.float32)
    color[...] = np.array(bg, np.float32)
    zbuf = np.full((H, W), -np.inf, np.float32)
    light = np.array([-0.35, 0.55, 0.75], np.float32)
    light /= np.linalg.norm(light)
    for (v, vt, faces, tex, _), P in zip(parts, proj):
        sx = (P[:, 0] - mid[0]) * scale + W / 2
        sy = H / 2 - (P[:, 1] - mid[1]) * scale
        sz = P[:, 2]
        if tex is not None:
            ta = np.asarray(tex, np.float32)
            th, tw = ta.shape[:2]
        for f in faces:
            (i0, t0), (i1, t1), (i2, t2) = f
            x = np.array([sx[i0], sx[i1], sx[i2]])
            y = np.array([sy[i0], sy[i1], sy[i2]])
            xmin, xmax = int(max(0, np.floor(x.min()))), int(min(W - 1, np.ceil(x.max())))
            ymin, ymax = int(max(0, np.floor(y.min()))), int(min(H - 1, np.ceil(y.max())))
            if xmin > xmax or ymin > ymax:
                continue
            den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
            if abs(den) < 1e-9:
                continue
            # normal da face (no espaço girado) para a luz; renderiza os dois lados
            p0, p1, p2 = P[i0], P[i1], P[i2]
            n = np.cross(p1 - p0, p2 - p0)
            nl = np.linalg.norm(n)
            if nl == 0:
                continue
            n /= nl
            if n[2] < 0:
                n = -n
            shade = 0.45 + 0.65 * max(0.0, float(n @ light))
            gx, gy = np.meshgrid(np.arange(xmin, xmax + 1) + 0.5, np.arange(ymin, ymax + 1) + 0.5)
            w0 = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den
            w1 = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den
            w2 = 1 - w0 - w1
            inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
            if not inside.any():
                continue
            z = w0 * sz[i0] + w1 * sz[i1] + w2 * sz[i2]
            zb = zbuf[ymin:ymax + 1, xmin:xmax + 1]
            m = inside & (z > zb)
            if not m.any():
                continue
            zb[m] = z[m]
            cb = color[ymin:ymax + 1, xmin:xmax + 1]
            if tex is not None and len(vt):
                u = w0 * vt[t0, 0] + w1 * vt[t1, 0] + w2 * vt[t2, 0]
                vv = w0 * vt[t0, 1] + w1 * vt[t1, 1] + w2 * vt[t2, 1]
                tx = np.clip(((u % 1) * (tw - 1)).astype(int), 0, tw - 1)
                ty = np.clip(((1 - (vv % 1)) * (th - 1)).astype(int), 0, th - 1)
                c = ta[ty[m], tx[m]]
                rgb = c[:, :3]
            else:
                rgb = np.array([150, 140, 130], np.float32)
            cb[m, :3] = rgb * shade
            cb[m, 3] = 255
    return Image.fromarray(np.clip(color, 0, 255).astype(np.uint8), "RGBA")
