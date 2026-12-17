"""Shenlong sculpt. Local frames for the spine, skull, antlers and four hands."""
from math import sin, cos, pi
from collections import defaultdict
import bpy
import numpy as np

INK = '16141A'
BRONZE = '584035'
GOLD = 'E4A258'
BONE = 'FFF0CD'
COAL = '26252A'
FIRE = ['4A0A18', 'B2141B', 'E53418', 'FF7731']
CREAM = ['A55E2D', 'EBB96C', 'FFEBC0', 'FFF9DA']
HORN = ['5A301D', 'CE8943', 'FFE2A2', 'FFF4D4']
HAIR = ['501123', '8B101A', 'C72119', 'F94A21']
ARMOR = ['211F25', '49352B', '785435', 'D79750']
TAU = 2*pi


def spline(knots, t):
    rows = np.asarray(knots, float)
    j = np.minimum(t.astype(int), len(rows)-2)
    f = (t-j)[..., None]
    a, b, c, d = (rows[np.clip(j+i, 0, len(rows)-1)] for i in (-1, 0, 1, 2))
    return b+.5*f*((c-a)+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))


def unit(v):
    return v / np.maximum(1e-8, np.linalg.norm(v, axis=-1, keepdims=True))


def color(c):
    return ((np.array(list(bytes.fromhex(c)))/255+.055)/1.055)**2.4


def gradient(colors, t):
    values = np.array([color(c) for c in colors])
    return np.stack([np.interp(t, np.linspace(0, 1, len(values)), v) for v in values.T], -1)


class Workshop:
    """Accumulate closed ring meshes, grouped by material and articulation."""
    def __init__(self):
        self.parts = defaultdict(list)
        self.transform = lambda p: p
        self.region = 'Spine'

    def rings(self, name, points, colors, material='Bronze', reverse=False):
        points = self.transform(points)
        shade = np.broadcast_to(color(colors) if isinstance(colors, str) else colors, points.shape)
        if reverse:
            points, shade = points[:, ::-1], shade[:, ::-1]
        self.parts[self.region, name, material].append((points, shade))

    def stroke(self, name, rows, pigments, material='Bronze', n=12, steps=5, axis=(0, 0, 1), flute=0):
        # Rotation-minimising frame keeps curled whiskers and hooked nails round.
        t = np.linspace(0, 1, steps*(len(rows)-1)+1)
        section = spline(rows, t*(len(rows)-1))
        path = section[:, :3]
        tangent = unit(np.gradient(path, axis=0))
        u = unit(np.cross(axis, tangent))
        for i in range(1, len(u)):
            a = u[i-1] - tangent[i]*np.dot(u[i-1], tangent[i])
            u[i] = a/max(np.linalg.norm(a), 1e-7)
        v = np.cross(tangent, u)
        theta = np.arange(n)*TAU/n
        w = np.maximum(.002, section[:, 3])
        h = np.maximum(.002, section[:, -1])
        rib = 1+flute*np.cos(5*theta)
        p = (path[:, None] + u[:, None]*np.outer(w, rib*np.cos(theta))[..., None]
             + v[:, None]*np.outer(h, rib*np.sin(theta))[..., None])
        c = pigments if isinstance(pigments, str) else gradient(pigments, t)[:, None]
        if flute:
            c = (color(c) if isinstance(c, str) else c)*(1+.28*np.cos(5*theta))[:, None]
        self.rings(name, p, c, material)

    def oval(self, name, xyz, size, pigment, material='Bronze', tilt=0, n=20):
        a = np.linspace(-1.569, 1.569, n//2+1)[:, None]
        b = np.arange(n)*TAU/n
        x = size[0]*np.cos(a)*np.cos(b)
        y = size[1]*np.cos(a)*np.sin(b)
        z = size[2]*np.sin(a)
        p = np.stack([x*cos(tilt)-z*sin(tilt), y, x*sin(tilt)+z*cos(tilt)], -1)
        self.rings(name, p+xyz, pigment, material)

    def finish(self, collection, root, shader):
        for (region, name, finish), sections in self.parts.items():
            vertices, colors, quads, caps = [], [], [], []
            offset = 0
            for points, tint in sections:
                m, n = points.shape[:2]
                ring = np.arange(n) + offset
                left = np.arange(m-1)[:, None]*n+ring
                right = np.roll(left, -1, axis=1)
                quads.append(np.stack([left, right, right+n, left+n], -1).reshape(-1, 4))
                caps.extend((ring[::-1], ring+(m-1)*n))
                vertices.append(points.reshape(-1, 3))
                colors.append(tint.reshape(-1, 3))
                offset += m*n
            mesh = bpy.data.meshes.new(region+'.'+name)
            mesh.from_pydata(np.concatenate(vertices).tolist(), [],
                             np.concatenate(quads).tolist()+[q.tolist() for q in caps])
            mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
            attr = mesh.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
            rgba = np.ones((offset, 4), np.float32)
            rgba[:, :3] = np.concatenate(colors)
            attr.data.foreach_set('color', rgba.ravel())
            mat = shader(finish)
            bs = mat.node_tree.nodes['Principled BSDF']
            if finish in ('Bronze', 'Damascene', 'Silken', 'Obsidian'):
                metal, rough = {'Bronze': (.55, .37), 'Damascene': (.64, .31),
                                'Silken': (.12, .43), 'Obsidian': (.6, .24)}[finish]
                bs.inputs['Metallic'].default_value = metal
                bs.inputs['Roughness'].default_value = rough
            if finish == 'Ember':
                bs.inputs['Emission Color'].default_value = (1, .29, .012, 1)
                bs.inputs['Emission Strength'].default_value = 3
            mesh.materials.append(mat)
            obj = bpy.data.objects.new(mesh.name, mesh)
            obj['form'] = name
            collection.objects.link(obj)
            obj.parent = root


# x, y, z, radius. Uniform arc stations preserve the density of overlapping scales.
AXIS = [(6.95,1.63,1.74,1.05), (5.2,2.46,1.4,1.02), (3.45,2.95,.94,1.07),
        (2.04,2.19,.5,1.17), (1.15,-.3,.05,1.23), (.3,-2.11,-.6,1.18),
        (-1.32,-2.52,-.8,1.07), (-2.72,-1.53,-.48,.95), (-3.7,1.08,.08,.79),
        (-4.95,2.1,.4,.68), (-6.38,1.63,.29,.54), (-6.9,-.04,-.3,.44),
        (-6.81,-1.76,-.82,.34), (-7.49,-2.85,-1.1,.22), (-8.55,-3.32,-.97,.03)]
PATH = spline(AXIS, np.linspace(0, len(AXIS)-1, 2001))
DIST = np.r_[0, np.cumsum(np.linalg.norm(np.diff(PATH[:, :3], axis=0), axis=1))]
L = DIST[-1]


def frame(s):
    t = np.interp(s, DIST, np.arange(len(PATH)))
    c = spline(PATH, t)
    d = unit((spline(PATH, t+1)-spline(PATH, t-1))[..., :3])
    side = unit(np.cross(d, (0, 0, 1)))
    up = np.cross(side, d)
    roll = .72*np.sin(s*.56-.8)
    return c[..., :3], c[..., 3:4], (side*np.cos(roll)[..., None]+up*np.sin(roll)[..., None]), (
        up*np.cos(roll)[..., None]-side*np.sin(roll)[..., None])


def skin(s, a, h=0):
    c, r, u, v = frame(s)
    return c+(r+np.asarray(h)[..., None])*(u*np.sin(a)[..., None]+v*np.cos(a)[..., None])


def trunk(w):
    s = np.linspace(.001, L, 360)[:, None]
    a = np.arange(64)*TAU/64
    w.rings('Underskin', skin(s, a), INK)
    # Shallow shield-shaped shells in staggered ranks, each with a bevel and raised keel.
    rows = np.linspace(0, L-.56, 73)
    ds = rows[1]
    theta = np.arange(14)*TAU/14
    for side in (-1, 1):
        for j in range(11):
            if not j and side < 0:
                continue
            station = rows[:, None, None]+ds*(j%2)*.5
            rr = np.interp(station, DIST, PATH[:, 3])
            f = np.array([.82, 1, .94, .72, .15])[:, None]
            x = station+ds*(.73*np.cos(theta)*f+.1)
            angle = side*(j*.219+.16*f*np.sin(theta)*(1-.32*np.cos(theta)))
            raised = np.array([-.035, .025, .051, .066, .09])[:, None]
            points = skin(x, angle, rr*(raised+.044*f*np.cos(theta)))
            base = ['110E13','563B24','B67C40','47332C','27252A']
            if j >= 8:
                base = ['45281D','B47339','FFE29B','F4CE92','D2995D']
            shade = np.array([color(c) for c in base])[:, None, :]
            shade = shade*(.75+.27*np.cos(theta))[:, None]
            for i, p in enumerate(points):
                w.rings('Scales' if j < 8 else 'Flank', p, shade*(1+.21*sin(733*i+j*77)),
                        reverse=side > 0)
    # Segmented belly plates, bounded by two rails of geometric thunder scrolls.
    for i, t in enumerate(rows):
        a = np.linspace(2.31, TAU-2.31, 28)[None, :]
        p = skin(t+np.array([-.18,-.12,.1,.21,.23])[:, None]+.11*np.cos(a),
                 a, np.array([-.03,.035,.075,.05,-.02])[:, None])
        w.rings('Plastron', p, gradient(CREAM, np.array([0,.55,.95,.76,0]))[:, None], 'Gilt')
    for side in (-1, 1):
        for a in (1.06, 1.51):
            line = skin(s[:, 0], np.array(a*side), .093)
            w.stroke('Filigree', [(*p,.026) for p in line], HORN, 'Damascene', 8, 1)
        for t in np.arange(.4, L-2, .57):
            motif = [(-.28,.16),(-.24,-.15),(.20,-.15),(.20,.10),(-.10,.10),(-.10,-.03),(.06,-.03)]
            u, v = np.array(motif).T
            line = skin(t+u, side*(1.285+v), .108)
            w.stroke('Thunder key', [(*p,.032) for p in line], [GOLD,BONE,GOLD], 'Gilt', 7, 2)
    for i, t in enumerate(np.arange(.6, L-1.8, .48)):
        k = .67+.31*cos(i*.96)
        points = []
        for u, a, b, r in [(0,0,.01,.19),(.16,.04,.34,.18),(.48,.14,.65,.125),
                            (.72,.24,.81,.085),(1.13,.22,1.1,.002)]:
            p, radius, side, up = frame(t+u)
            points.append((* (p+radius*(side*(a+(.64+.27*sin(i*1.7))*b*(-1 if i%3 else 1))+up*(1+k*b))), r*radius.item()))
        w.stroke('Dorsal crest', points, HORN if i%5==1 else FIRE if i%2 else HAIR, 'Gilt', 12, 4)


def crown(w):
    w.region = 'Head'
    roll, yaw = -1.08, -.18
    def skull(p):
        x, y, z = p.transpose(2,0,1)
        v = y*cos(roll)-z*sin(roll)
        return np.stack([6.87+x*cos(yaw)-v*sin(yaw), 1.68+x*sin(yaw)+v*cos(yaw),
                         1.74+y*sin(roll)+z*cos(roll)], -1)
    w.transform = skull
    tube, oval = w.stroke, w.oval
    tube('Cranium', [(-1.64,0,0,.57,.56),(-.9,0,0,1.02,1.02),(-.08,0,0,1.06,1.13),
                      (.5,0,0,.89,.9),(1,0,.02,.64,.62),(1.78,0,.02,.55,.52),
                      (2.12,0,.04,.65,.5),(2.42,0,.06,.51,.36),(2.52,0,.08,.05,.03)],
         ['281E24','472E26','735139','402923','9B6537'], n=36)
    tube('Mandible', [(-.7,0,-.47,.77,.55),(.28,0,-.69,.87,.43),(.97,0,-1.14,.6,.27),
                      (1.65,0,-1.46,.5,.23),(2,0,-1.45,.43,.28),(2.18,0,-1.39,.03,.04)],
         [BRONZE,GOLD,'E8B472','FFE3AC'], 'Gilt', n=24)
    tube('Gullet', [(.22,0,-.59,.76,.55),(.63,0,-.68,.69,.38),(1.13,0,-.86,.5,.15),
                    (1.72,0,-1.15,.36,.11),(2.02,0,-1.23,.02,.02)], ['1F0C12','5B0C19','CF2731'])
    for side in (1,-1):
        def draw(name, rows, colors, *args, **kwargs):
            tube(name, [(x,side*y,z,*r) for x,y,z,*r in rows], colors, *args, **kwargs)
        draw('Lip', [(.29,.71,-.52,.085),(.76,.64,-.43,.105),(1.25,.54,-.36,.09),
                     (1.97,.57,-.35,.088),(2.39,.36,-.23,.05)], CREAM, 'Gilt')
        draw('Gum', [(.48,.64,-.6,.08),(1,.56,-.94,.09),(1.73,.44,-1.23,.075),
                     (2.09,.36,-1.19,.05)], ['762924','AC3D2C'])
        for i in range(6):
            x = .91+.257*i
            h = .16+.044*i+(.35 if i==4 else 0)
            draw('Fangs', [(x,.49,-.29,.106),(x,.53,-.43,.095),(x-.04,.54,-.36-h*.68,.061),
                           (x-.17,.53,-.34-h,.003)], CREAM, 'Pearl')
            if i in (1,2,3,5):
                z = -.92-.24*(i/4)
                draw('Fangs', [(x-.1,.42,z-.12,.09),(x-.09,.44,z,.073),
                               (x-.15,.44,z+(.38 if i==5 else .19),.003)], CREAM, 'Pearl')
        oval('Muzzle', (2.09,side*.34,.11),(.42,.36,.39),'885537')
        oval('Naris', (2.24,side*.594,.235),(.198,.109,.16),INK,'Obsidian',-.38)
        draw('Alar curl', [(1.42,.47,.29,.026),(1.98,.63,.45,.112),(2.28,.59,.435,.084),
                           (2.43,.59,.25,.066),(2.34,.65,.103,.047),(2.22,.69,.128,.01)], HORN,'Gilt')
        oval('Temple', (.04,side*.81,-.12),(.73,.4,.61),'64412B')
        oval('Socket', (.51,side*.831,.313),(.51,.255,.35),INK,tilt=-.33)
        oval('Molten iris', (.57,side*1.02,.31),(.307,.134,.173),'FFBA28','Ember',-.32)
        oval('Slit', (.67,side*1.138,.29),(.055,.036,.155),INK,'Obsidian',-.23)
        oval('Glint', (.604,side*1.158,.36),(.047,.03,.036),BONE,'Spark')
        draw('Brow', [(1.23,.46,.51,.045),(.94,.78,.44,.14),(.62,1.01,.52,.16),
                      (.19,1.08,.8,.201),(-.26,.98,.97,.188),(-.71,1.12,1.3,.008)],
             [BRONZE,'975323',GOLD,'FCC876'], 'Damascene', 20, flute=.09)
        draw('Kohl', [(.98,.81,.21,.016),(.55,1.09,.096,.056),(.2,1.16,.174,.103),
                      (-.1,1.32,.46,.032),(-.42,1.41,.58,.003)], HORN,'Gilt')
        for i in range(4):
            z = .03-.19*i
            draw('Cheek blade', [(.49-.12*i,1,z,.04),(.003,1.15,z-.09,.154),
                 (-.38,1.24,z,.15),(-.99,1.55,z+.29,.09),(-1.45+.16*i,1.72,z+.62,.006)],
                 CREAM if i==2 else ARMOR, 'Damascene', 16, flute=.11)
        # Asymmetric rake separates both branching silhouettes in overhead projection.
        pitch = 1 if side==1 else .7
        def branch(rows):
            draw('Antlers', [(x, y+.32*(y-.62), z*pitch+side*max(0,y-1)*.48,r) for x,y,z,r in rows], HORN, 'Gilt', 24, 7, flute=.06)
        branch([(-.29,.62,.64,.32),(-.55,1.1,1.09,.26),(-1.03,1.69,1.32,.208),
                (-1.8,2.16,1.31,.174),(-2.23,2.75,1.61,.14),(-3.1,3.04,1.67,.09),
                (-3.55,3.38,1.95,.055),(-3.64,3.74,2.23,.004)])
        for i,(x,y,z) in enumerate([(-.95,1.57,1.31),(-1.88,2.26,1.37),(-2.8,2.93,1.69)]):
            branch([(x,y,z,.163-i*.018),(x+.02,y+.34,z+.12,.122-i*.017),
                    (x-.16,y+.66,z+.38,.086-i*.012),(x-.14,y+1,z+.55,.004)])
        branch([(-2.2,2.73,1.57,.111),(-2.71,2.52,1.72,.091),(-3.13,2.45,2.03,.05),
                (-3.52,2.49,2.27,.003)])
        for i in range(5):
            draw('Beard', [(1.91-i*.18,.22,-1.59,.096),(1.86-i*.22,.42,-1.95,.109),
                 (1.36-i*.29,.52,-2.23-.14*i,.083),(.98-i*.36,.44,-2.62-.1*i,.044),
                 (.53-i*.4,.62,-2.72-.08*i,.003)], CREAM if i%2==0 else HAIR, 'Silken')
        for i in range(12):
            t = i/11
            a = t*2.55-.24
            y,z = 1.14*sin(a),1.12*cos(a)
            length = 3.06+.96*sin(i*5+side)+1.4*(1-t)
            for sub in (0,1):
                rows = []
                for u,r in [(0,.11),(.17,.35),(.37,.29),(.53,.22),(.72,.15),(.9,.076),(1,.003)]:
                    v = 1+u*(1.12+.38*sin(4*i))+.3*sin(9*u+i)*u
                    rows.append((-.48-length*u, y*v+u*.25+sub*.14,
                                 z*v+.38*sin(11*u+5*t)*u+.65*u+sub*.12,r*(.58 if sub else 1)))
                draw('Flame mane', rows, CREAM if (i==6 or i==9) and not sub else
                     (FIRE if (i+sub)%3 else HAIR), 'Silken', 16, 5, flute=.16)
        for i in range(3):
            draw('Face tracery', [(1.68,.53,.24-.13*i,.018),(1.28,.64,.17-.12*i,.048),
                 (1.04,.76,.03-.12*i,.037),(.75,.89,-.15-.12*i,.003)], [GOLD,BRONZE,GOLD], 'Gilt')
            draw('Brow flame', [(.8,.94,.47+i*.076,.036),(.28,1.09,.78+i*.084,.073),
                 (-.16,1.21,1.01+i*.104,.087),(-.7,1.25,1.14+i*.127,.058),
                 (-1.15,1.3,1.51+i*.14,.004)], FIRE if i else CREAM, 'Silken')
    for i in range(7):
        x = 1.81-.312*i
        z = .49+.65*max(0,1-(x+.1)*.55)
        tube('Frontlet', [(x+.22,0,z-.12,.06,.07),(x,0,z,.215,.103),
                          (x-.27,0,z+.2,.164,.114),(x-.56,0,z+.38,.01,.02)], ARMOR, 'Damascene', 16)
    w.transform = lambda p:p
    for side in (-1,1):
        anchor = skull(np.array([[[2.1,-.6,.15*side]]]))[0,0]
        x,y,z = anchor
        arc = [(x,y,z,.08),(x+.43,y+side*.4,z+.43,.07),
               (9.57,y+side*1.37,z+.51,.057),(9.05,y+side*2.13,z+.42,.049),
               (8.26,y+side*2.42,z+.13,.046),(7.34,y+side*2.31,z,.042),
               (6.61,y+side*2.78,z+.26,.037),(6.01,y+side*3.76,z+.82,.033),
               (5.14,y+side*4.65,z+.74,.026),(4.29,y+side*4.64,z+.52,.017),
               (3.9,y+side*5.17,z+.33,.003)]
        tube('Whisker',arc,CREAM,'Pearl',16,10)


LIMBS = [
    ((2.52,2.6,.64), (1.05,4.17,.88), (2.1,5.9,1.7), .49),
    ((1.82,1.63,.15), (2.96,-.88,-.47), (4.4,-1.78,.42), -.75),
    ((-3.38,.25,-.27), (-4.52,2.86,-.38), (-3.32,4.28,.08), 1.83),
    ((-2.51,-1.61,-.68), (-4.18,-2.99,-1.24), (-3.49,-4.68,-1.5), -1.13),
]


def limbs(w):
    for i, (base, elbow, wrist, angle) in enumerate(LIMBS):
        w.region = f'Leg{i}'
        a,b,c = map(np.array,(base,elbow,wrist))
        s = 1 if i%2==0 else -1
        w.stroke('Haunch', [(*a,.54),(*(.54*a+.46*b),.64),(*(.21*a+.79*b),.46),
                            (*b,.41),(*(.72*b+.28*c),.495),(*(.27*b+.73*c),.33),(*c,.278)],
                 [COAL,BRONZE,'342324','755338','402C24'],n=24,steps=8)
        for start,end,h in [(a,b,.6),(b,c,.43)]:
            v = unit(end-start)
            axis = unit(np.cross((0,0,1), v))
            for j in range(6):
                u=(j+.5)/6
                p=start*(1-u)+end*u
                r=h*(.97+.11*sin(u*5)-.23*u)
                for k in (-1,0,1):
                    n = axis*sin(k*.83)+np.array((0,0,1))*cos(k*.83)
                    center=p+n*r
                    w.stroke('Bracer', [(*(center-v*.27-n*.12),.091,.07),
                             (*center,.21,.108),(*(center+v*.17+n*.027),.154,.076),
                             (*(center+v*.32+n*.084),.003,.003)],ARMOR,'Bronze',10,3)
        for k in range(4):
            w.stroke('Spurs', [(*b,.16),(*(b+[-.38,.18*s,.2]),.182),
                 (*(b+[-.76-.1*k,.19*s*k,.43]),.113),
                 (*(b+[-1.76+.22*k,(.03+.35*k)*s,.44]),.004)], FIRE if k else HORN,'Silken')
        def palm(p):
            x,y,z = p.transpose(2,0,1)
            return c+np.stack([x*cos(angle)-y*sin(angle),x*sin(angle)+y*cos(angle),z], -1)
        w.transform = palm
        w.oval('Palm', (.23,0,0),(.54,.512,.322), BRONZE)
        for j, f in enumerate((-1.17,-.4,.38,1.24)):
            v=np.array([cos(f),sin(f),0])
            p=np.array([.32,(j-1.5)*.194,.007])
            q=p+v*(.9 if j in (1,2) else .68)
            w.stroke('Digits', [(*p,.191),(*(p+.31*v+[0,0,.158]),.215),(*(q-.12*v),.125),
                                 (*(q+[0,0,.045]),.152)], [COAL,'6D4A31','312322','B37236'],n=16)
            for step in range(4):
                o = p+.18*step*v+[0,0,(.26,.31,.29,.2)[step]]
                w.stroke('Finger plates', [(*(o-.14*v),.085,.04),(*o,.171,.074),
                        (*(o+.146*v+[0,0,.04]),.034,.012)], ARMOR, 'Damascene',12,3)
            w.oval('Knuckle', q+[0,0,.045],(.16,.162,.156),'614332','Damascene')
            bend = np.array([sin(f),-cos(f),0])*(1 if j>=2 else -1)
            w.stroke('Talons', [(*q,.138),(*(q+.24*v+[0,0,.04]),.121),
                     (*(q+.48*v+.059*bend+[0,0,-.07]),.084),
                     (*(q+.59*v+.205*bend+[0,0,-.23]),.046),
                     (*(q+.52*v+.45*bend+[0,0,-.42]),.003)],
                     ['905626','1C1717','080910','442D24','DE9A4D'],'Obsidian',16)
        w.transform = lambda p:p


def tail(w):
    w.region = 'Tail'
    for i in range(11):
        s = (i-5)/5
        path=[]
        for u,r in ((0,.08),(.26,.244),(.48,.21),(.64,.12),(.84,.072),(1,.033 if i==5 else .003)):
            path.append((-6.87-u*(2.74-abs(s)*.74+.17*sin(i*7)),
                         -1.94-1.52*sin(u*2.05)+s*u*1.62+u*.36*sin(i+u*10),
                         -.76+u*.55*cos(i*3)+u*(.26+.54*sin(i+u*6)),r))
        w.stroke('Tail silk',path,CREAM if i in (2,8) else FIRE if i%2 else HAIR,'Silken',16,flute=.14)


def sculpt(collection, root, shader):
    workshop = Workshop()
    trunk(workshop)
    crown(workshop)
    limbs(workshop)
    tail(workshop)
    workshop.finish(collection, root, shader)


def animate(meshes, phase):
    """Travelling lateral and vertical waves with independent distal follow-through."""
    phase %= TAU
    for mesh, (x,y,z) in meshes:
        region, name = mesh.name.split('.')[:2]
        station = x
        if region == 'Head':
            station = 6.87
        elif region.startswith('Leg'):
            leg = int(region[-1])
            a,b,c = map(np.array, LIMBS[leg][:3])
            station = a[0]
        lag = phase+.64*(station-6.87)
        load = np.clip((6.87-station)/14,0,1)
        dy = (.22+.86*load)*np.sin(lag)
        dz = (.19+.32*load)*np.cos(lag)
        dx = .29*np.sin(lag+.9)*np.sin(np.pi*load)**2
        if region == 'Head':
            dy += .074*(x-6.87)*sin(phase-.44)
            if name in ('Flame mane','Whisker','Beard'):
                reach = np.clip(((9.3 if name=='Whisker' else 7.4)-x)/4.2,0,1)
                dy += (.31+.14*np.sign(y-1.7))*reach*np.sin(phase*2-4*reach)
                dz += .23*reach*np.cos(phase*2-3*reach)
        elif region.startswith('Leg'):
            reach = np.clip(((x-a[0])*(c[0]-a[0])+(y-a[1])*(c[1]-a[1]))/
                            np.linalg.norm((c-a)[:2])**2,0,1)
            timing = lag-1.2*reach+leg*pi
            dx += .56*reach*np.sin(timing)
            dy += .29*reach*np.cos(timing)
            dz += .46*reach*np.sin(timing+.8)
        elif region == 'Tail':
            bend = np.clip((-x-6.87)/2.65,0,1)
            dy += .47*bend*np.sin(phase*2-3*bend)
            dx += .14*bend*np.sin(lag)
        elif name=='Dorsal crest':
            dy += .09*np.sin(lag*2)*np.maximum(z,0)
        points = np.column_stack((x+dx,y+dy,z+dz)).astype(np.float32)
        mesh.vertices.foreach_set('co', points.ravel())
        mesh.update()
