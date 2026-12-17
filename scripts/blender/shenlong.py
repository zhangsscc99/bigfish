"""Shenlong encircling the setting sun. All surfaces are built in Blender.

Layout coordinates follow the square containing the dragon in ref1, with
depth towards the viewer. Reflect Y once when committing the mesh to XY.
"""
from collections import defaultdict
from functools import lru_cache
from math import cos, sin, pi, tau
from random import Random

import bpy
import numpy as np
from mathutils import Vector as V, noise


@lru_cache(None)
def color(h):
    return V(tuple(((int(h[i:i+2], 16)/255+.055)/1.055)**2.4 for i in (0, 2, 4)))


def paint(stops, u):
    if isinstance(stops, str):
        return color(stops)
    k = max(0, min(.999999, u))*(len(stops)-1)
    i = int(k)
    return color(stops[i]).lerp(color(stops[i+1]), k-i)


def spline(keys, u):
    t = max(0, min(1, u))*(len(keys)-1)
    i = min(int(t), len(keys)-2)
    t -= i
    return tuple(b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
                 for a,b,c,d in zip(keys[max(0,i-1)], keys[i], keys[i+1], keys[min(i+2,len(keys)-1)]))


class Surface:
    def __init__(self):
        self.xyz, self.rgb, self.faces, self.weights = [], [], [], []

    def point(self, p, ink, rig):
        self.xyz.append((p[0]-290, 290-p[1], p[2]))
        self.rgb.append((*ink, 1))
        self.weights.append(rig)

    def bridge(self, base, n, rows, caps=True):
        if caps:
            self.faces.append(tuple(range(base, base+n)))
        for i in range(base, base+n*(rows-1), n):
            for j in range(n):
                a, b = i+j, i+(j+1)%n
                self.faces.append((a, a+n, b+n, b))
        if caps:
            end = base+n*rows
            self.faces.append(tuple(range(end-1,end-n-1,-1)))

    def finish(self, name, finish, col, root, shader):
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.xyz, [], self.faces)
        data.polygons.foreach_set('use_smooth', np.ones(len(self.faces), dtype=bool))
        for attr, values in [('Pigment', self.rgb), ('Motion', self.weights)]:
            layer = data.color_attributes.new(name=attr, type='FLOAT_COLOR', domain='POINT')
            layer.data.foreach_set('color', np.asarray(values, dtype='f').ravel())
        data.color_attributes.active_color_index = 0
        material = shader(finish)
        bs = material.node_tree.nodes['Principled BSDF']
        if finish in ('Ember', 'Sun', 'Honey'):
            tree = material.node_tree
            tree.links.new(bs.inputs['Base Color'].links[0].from_socket, bs.inputs['Emission Color'])
            bs.inputs['Emission Strength'].default_value = dict(Ember=.12, Sun=.83, Honey=2.2)[finish]
            if finish=='Sun':
                bs.inputs['Base Color'].default_value = (0,0,0,1)
                tree.links.remove(bs.inputs['Base Color'].links[0])
                bs.inputs['Specular IOR Level'].default_value = 0
        if finish == 'Ink':
            bs.inputs['Specular IOR Level'].default_value = .19
        data.materials.append(material)
        obj = bpy.data.objects.new(name, data)
        col.objects.link(obj)
        obj.parent = root
        obj['form'] = name
        if name in ('Sol','Mist'):
            obj.visible_shadow = False
            obj['overhead_only'] = True


# Motion stores distance down the spine, free end weight, phase delay and toe fan.
REST = (0, 0, 0, 0)
RED = ('490919','99101C','DA1714','FF4824','9B1417')
GOLD = ('874729','D89B50','FFE193','FFF2C4','FFF9E7')
MILK = ('BE753E','FFDC93','FFF1C9','FFF9E8')
BONE = ('A66838','FCD187','FFF2C5','FFFFEB')
SCALE = ('13121B','25242A','39363A','1E2029','303038')
BELLY = ('975530','EBAF66','FFE2A1','FFF2C8','FFFAE3')
UP = V((0,0,1))


def stroke(name, keys, palette, finish='Silk', *, n=10, steps=4, depth=.8,
           rig=REST, flute=0, streak=0):
    """Tapered swept ellipse, optionally fluted along the grain."""
    out = parts[name, finish]
    base = len(out.xyz)
    count = (len(keys)-1)*steps
    rows = [spline(keys, k/count) for k in range(count+1)]
    pts = [V(row[:3]) for row in rows]
    for k, (p,row) in enumerate(zip(pts, rows)):
        t = k/count
        tangent = (pts[min(k+1,count)]-pts[max(0,k-1)]).normalized()
        a = UP.cross(tangent).normalized()
        b = tangent.cross(a)
        r = max(.025, row[3])
        ink = paint(palette, t)
        motion = rig(t) if callable(rig) else rig
        for j in range(n):
            ang = tau*j/n
            grain = cos(ang*4+.5*sin(t*7))
            pos = p + (a*cos(ang)+b*(depth*sin(ang)))*r*(1+flute*grain)
            out.point(pos, ink*(1+streak*grain+.14*sin(ang)), motion)
    out.bridge(base, n, len(rows))


def gem(name, x,y,z, w,h,d, ink, angle=0, finish='Silk', rig=REST, n=24):
    out = parts[name, finish]
    base = len(out.xyz)
    a,b = V((cos(angle),sin(angle),0))*w, V((-sin(angle),cos(angle),0))*h
    p = V((x,y,z))
    for i in range(n//2+1):
        el = (i/(n//2)-.5)*(pi-.001)
        for j in range(n):
            u = tau*j/n
            out.point(p+(a*cos(u)+b*sin(u))*cos(el)+UP*(d*sin(el)), paint(ink,.5+.5*sin(el)), rig)
    out.bridge(base, n, n//2+1)


SPINE = [
    (232,145,112,28), (183,114,106,37), (114,91,83,41),
    (69,127,48,40), (57,202,14,39), (54,277,-7,38),
    (83,339,-16,39), (152,390,-27,40), (218,440,-18,39),
    (285,508,14,38), (356,530,38,37), (431,505,44,35),
    (492,435,20,34), (523,353,-14,34), (531,273,-32,37),
    (506,195,-45,38), (451,125,-59,36), (391,82,-69,34),
    (319,66,-73,30), (247,77,-69,23), (188,98,-61,14), (132,90,-40,2)
]


class Arc:
    """Arc length interpolation and a smoothly tilted local cross section."""
    def __init__(self, keys, segments):
        samples = [spline(keys, i/segments) for i in range(segments+1)]
        self.path = np.array(samples)
        self.lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.path[:,:3],axis=0),axis=1))]
        self.length = self.lengths[-1]

    def sample(self, s):
        i = min(len(self.path)-2, max(0,int(np.searchsorted(self.lengths,s))-1))
        t = (s-self.lengths[i])/(self.lengths[i+1]-self.lengths[i])
        return self.path[i]*(1-t)+self.path[i+1]*t

    @lru_cache(4096)
    def frame(self, s):
        p = self.sample(s)
        t = V((self.sample(s+.8)-self.sample(s-.8))[:3]).normalized()
        a = UP.cross(t).normalized()
        return V(p[:3]), t, a, t.cross(a), max(.2,p[3])


def armour(arc, prefix, rows, cols, drive, belly=False):
    """Staggered, domed kite scales and broad interlocking belly scutes."""
    shell = parts[prefix+' hide','Ink']
    plates = parts[prefix+' scales','Ink']
    ventral = parts[prefix+' ivory','Silk']
    da = tau/cols
    ds = arc.length/rows

    def roll(s):
        # Turn the belly towards the camera on the bottom bend, then away.
        u = s/arc.length
        return 2.111+.14*sin(14*u)-3.11*max(0,1-((u-.49)/.157)**2)**2

    def point(s, theta, dr):
        p,_,a,b,r = arc.frame(s)
        return p+(a*cos(theta)+b*sin(theta))*(r+dr*r/36)

    def under(s,theta):
        return belly and 0 <= (theta-roll(s))%tau < 1.98

    start = len(shell.xyz)
    for i in range(rows+1):
        s = ds*i
        for j in range(cols*2):
            theta = j*da/2
            pigment = 'BD8046' if under(s,theta) else '100F16'
            shell.point(point(s,theta,-.55),color(pigment),drive(s))
    shell.bridge(start,cols*2,rows+1)

    # Each lozenge has a shadowed seat, thin polished bevel and raised ridge.
    contour = [(-.98,0),(-.66,-.32),(-.12,-.52),(.52,-.32),(1.07,0),(.52,.32),(-.12,.52),(-.66,.32)]
    for i in range(rows):
        s = ds*(i+.5)
        for j in range(cols):
            ang = (j+.5*(i%2))*da
            if under(s,ang):
                continue
            mid = paint(SCALE,rng.random())
            rim = mid.lerp(color('C79661'),rng.uniform(.075,.32))
            start = len(plates.xyz)
            for size,h in ((1.05,-.8),(.96,.19),(.83,.52),(.38,1.14),(.02,1.53)):
                for u,v in reversed(contour):
                    l = s+u*ds*size
                    ink = color('110F17') if h<0 else rim if h<.4 else mid*(.84+.44*u+.29*v+.17*h)
                    plates.point(point(l,ang+da*v*size,h+.32*u),ink,drive(l))
            plates.bridge(start,8,5,False)
    if belly:
        for i in range(rows//2):
            start = len(ventral.xyz)
            for d,h,tint in ((-.12,-.2,0),(0,.84,.36),(.24,1.34,.76),(.79,1.44,.88),(.98,1.16,.56),(1.07,-.3,.04)):
                for j in range(23):
                    v = j/22
                    s = (i+d+.31*sin(v*pi))*ds*2
                    a = roll(s)+2.05*v-.035
                    c = paint(BELLY,tint)*(.40+.48*sin(pi*v)**.45)
                    ventral.point(point(s,a,h+.42*sin(v*5*pi)),c,drive(s))
            # An open strip across the belly. Increasing angle then distance.
            for k in range(start,start+5*23,23):
                for j in range(k,k+22):
                    ventral.faces.append((j,j+23,j+24,j+1))


def dorsal(arc):
    for i in range(112):
        start = (i+.75)*arc.length/118
        u = start/arc.length
        length = rng.uniform(49,102)
        # At the turn the crest rolls over the far side of the spine.
        flip = max(0,1-((u-.49)/.165)**2)**2
        for layer in range(3):
            base = .31+layer*.26+rng.uniform(-.16,.16)
            angle = base-flip*(pi+base-.52)
            high = rng.uniform(12,31)*(1 if layer==0 else .64)
            phase = rng.uniform(0,tau)
            width = rng.uniform(4.0,8.2)*(1-.21*layer)
            pigment = [('43071A','710A1B','B21720','E32018','9C0613'),
                       RED, ('75101B','C40C13','ED2316','FF642E','E82D12')][layer]
            if layer==2 and i%9==3:
                pigment = GOLD
                width *= .52
            keys = []
            for j in range(10):
                t = j/9
                s = min(arc.length,start+length*t)
                p,_,a,b,r = arc.frame(s)
                curl = sin(8*t+phase)*8*t+sin(11*t)*3
                h = r*.83+high*sin(t*pi*.76)**.8+curl+3*t
                theta = angle+.16*sin(6*t+phase)
                q = p+(a*cos(theta)+b*sin(theta))*h
                keys.append((*q,width*(1-t)**.77*(1+.35*sin(8*t+phase))))
            stroke('Crest',keys,pigment,'Ember',steps=3,n=12,depth=.51,streak=.47,
                   rig=lambda t:(start+t*length,t,phase,0))


def sunset():
    # Slightly convex lacquer disc. Fbm gives mottling without a bitmap.
    disk = parts['Sol','Sun']
    n = 400
    rings = 106
    for k in range(rings+1):
        r = max(.0001,k/rings)
        for j in range(n):
            a = -tau*j/n
            x,y = r*cos(a),r*sin(a)
            f = noise.fractal(V((x*3,y*3,5)),.76,2.1,6)
            w = .38+.35*y+.21*f+.12*r*r+.05*sin(y*54+f)*y*y
            c = paint(('720D21','A80E20','CF241C','F4461D','FF9B3D'),w)
            disk.point((298+149*x,328+149*y,-118+10*(1-r*r)),c,REST)
    disk.bridge(0,n,rings+1,False)
    edge = [(298+149*cos(i*tau/96),328+149*sin(i*tau/96),-118,.98) for i in range(97)]
    stroke('Sol',edge,'FFA340','Sun',steps=2)


def sculpt(col, root, shader):
    global parts,rng
    parts,rng = defaultdict(Surface),Random(418)
    arc = Arc(SPINE,630)
    armour(arc,'Coil',262,26,lambda s:(s,0,0,0),True)
    rng.seed(885)
    dorsal(arc)
    sunset()
    vapour()
    torso = set(parts)
    face()
    # Incline the head towards the sun, carrying the antlers and jaw with it.
    for key in set(parts)-torso:
        batch = parts[key]
        batch.xyz = [(x,y,z+.55*(y-145)*min(1,max(0,(x+175)/95))) for x,y,z in batch.xyz]
    limbs()
    for (name,finish),batch in parts.items():
        if batch.xyz:
            batch.finish(name,finish,col,root,shader)
    parts.clear()


def locks(name, keys, count, spread, width, palette, anchor=0):
    """Comb locks into irregular flamed clumps with much finer flyaways."""
    for i in range(count):
        f = i/(count-1)-.5
        phase = rng.uniform(0,tau)
        freq = rng.uniform(10,16)
        r = width*rng.uniform(.63,1.2)
        if i%4==1:
            r *= .31
        length = rng.uniform(.69,.965)
        pal = palette[i%len(palette)]
        rows = []
        for k in range(18):
            t = k/17
            p = V(spline(keys,min(1,t*length)))
            q = V(spline(keys,min(1,(t+.03)*length)))
            side = UP.cross(q-p).normalized()
            wave = sin(phase+freq*t)+.46*cos(21*t+phase)
            p += side*(spread*f*(.52+.61*t)+wave*(.42+min(4,spread/9)*t))
            p.z += 5*cos(phase)+wave*1.6
            rows.append((*p,r*(.94+.21*sin(15*t+phase))*(1-t**1.46)))
        stroke(name,rows,pal,'Ember' if pal not in (GOLD,MILK) else 'Silk',
               n=12,steps=3,depth=.56,streak=.48,flute=.085,
               rig=lambda t:(anchor,t,phase,0))


def mane():
    wine = ('2C0917','5F0817','920913','C91B1B','770710')
    flame = ('640812','BD1114','FB381D','D5160C','FF592B')
    locks('Mane',[(237,135,121),(177,82,123),(117,51,106),(60,34,99),(36,70,75)],
          29,78,10,[wine,RED,flame,RED,wine])
    locks('Mane',[(238,139,128),(200,78,116),(166,34,109),(121,6,88)],
          18,47,8,[wine,flame,RED])
    locks('Mane',[(246,162,120),(204,156,138),(157,139,115),(93,142,101),(48,123,87)],
          24,47,8,[wine,RED,RED,flame])
    locks('Mane',[(242,144,142),(200,115,140),(148,104,130),(94,78,127),(43,93,118)],
          16,35,7,[wine,RED,flame,MILK,RED])
    locks('Silk',[(243,162,149),(206,137,148),(165,121,137),(128,124,136),(69,95,119)],
          8,20,4,[GOLD,MILK,MILK])


def antlers():
    # Unequal depth and branch angles keep the two crowns separated.
    beams = [
        [(251,128,139,10),(230,94,143,9),(220,63,147,7),(202,35,146,5),(192,13,142,3),(193,-6,135,0)],
        [(237,126,149,10),(205,100,156,10),(181,78,161,7),(161,65,166,6),(132,59,168,4),(119,46,165,3),(114,20,163,0)],
        [(219,69,146,5),(219,47,148,3),(213,26,149,2),(217,5,149,0)],
        [(230,95,145,6),(209,76,147,4),(196,59,150,2),(179,49,152,0)],
        [(185,82,161,6),(169,55,165,4),(167,33,167,3),(154,7,165,0)],
        [(162,66,165,4),(151,49,170,3),(139,33,169,0)],
        [(208,101,156,6),(184,95,161,4),(161,80,160,0)]]
    for keys in beams:
        stroke('Antler',keys,GOLD,'Gilt',steps=6,n=20,flute=.085,streak=.23)
        ridge = [(x+1,y,z+r*.77,r*.18) for x,y,z,r in keys]
        stroke('Antler ridge',ridge,MILK,steps=6)
    for x,y,z,r in beams[1][1:4]+beams[0][1:3]:
        stroke('Burr',[(x-r,y+2,z,r*.27),(x-2,y+4,z+r*.8,r*.29),(x+r,y-4,z,.2)],BONE)


def face():
    mane()
    antlers()
    ivory = ('85422B','C98F51','FFE3A3','FFEFC9')
    # Skull and narrow nasal bridge.
    stroke('Skull',[(197,123,114,26),(224,137,120,35),(249,145,125,29),
                    (266,158,125,17),(284,172,127,12),(300,177,127,9)],ivory,n=28,depth=.85)
    stroke('Ear',[(225,131,148,8),(206,123,154,10),(185,105,151,5),(171,85,148,0)],GOLD)
    stroke('Ear velvet',[(219,131,154,4),(204,121,161,6),(182,103,155,0)],'592231')
    stroke('Throat',[(235,159,120,18),(253,174,125,16),(261,198,125,11),(261,210,126,7)],'420B18',n=20)
    stroke('Tongue',[(250,172,136,6),(261,185,138,5),(266,202,139,2)],('71101C','E12E34','FF775C'))
    stroke('Jaw',[(229,162,133,13),(247,181,138,10),(254,201,135,8),(267,209,132,6),(273,205,133,1)],ivory,n=18)
    stroke('Gums',[(241,159,138,5),(260,169,141,6),(276,182,138,4),(301,190,131,3)],'670F1C')
    for j,(x,y,h) in enumerate([(259,170,9),(268,177,8),(276,182,10),(283,185,8),(292,187,14),(299,188,7)]):
        stroke('Fangs',[(x,y,136,3.4),(x-1,y+h*.6,137,2.2),(x-5,y+h,137,0)],BONE,n=12)
    for x,y,h in [(257,194,6),(261,200,7),(267,205,11),(272,205,6)]:
        stroke('Fangs',[(x,y,137,2.7),(x+3,y-h*.5,138,1.6),(x+4,y-h,139,0)],BONE)
    stroke('Lip',[(218,149,145,5),(240,158,148,9),(261,165,146,7),(282,179,143,6),
                  (295,182,143,5),(305,185,138,1)],ivory,n=20)
    for i in range(4):
        x, y = 266+4*i, 153+3*i
        stroke('Bridge',[(x+4,y-3,137,1),(x,y,145,2.3),(x-2,y+5,144,.1)],GOLD)
    stroke('Nose',[(267,155,135,7),(281,165,135,8),(298,173,136,10),(307,178,132,6),(309,181,132,1)],GOLD,n=16)
    gem('Nostril',297,173,145,5,3.6,1.7,'25131C',.78)
    gem('Nostril',306,174,137,2.4,3,1.4,'25131C',.44)
    stroke('Nasal curl',[(291,174,146,1),(292,168,146,2),(298,168,146,2),(302,174,145,.2)],BONE)
    # Deep angled socket, lit iris, slit pupil and a white catchlight.
    gem('Socket',253,146,149,17,9,4,'300F18',.46,'Ink')
    gem('Eye',257,147,153,8.4,5.6,2.1,'FF8707',.4,'Honey')
    gem('Fire',258,148,155,5.1,4.4,1,'FFDA22',.34,'Honey')
    gem('Pupil',260,148,156,1.34,4,.75,'210E16',.09)
    gem('Glint',257,146,157,1.74,1.74,.64,'FFFAE4',0,'Spark')
    stroke('Eyelid',[(231,133,150,2),(243,144,154,3),(255,154,154,2),(267,153,153,0)],GOLD)
    for j in range(4):
        stroke('Crown',[(263-4*j,145-4*j,151,3),(253-4*j,129-5*j,150,6),
                        (247-4*j,109-6*j,145,3),(239-5*j,84-6*j,138,0)],GOLD,n=14)
    stroke('Brow',[(269,151,154,1),(260,140,157,6),(244,133,156,8),(225,125,154,6),
                   (211,111,154,1)],('AE5C1A','FFE7A8','FFD587','D98230','A4361A'),n=20,flute=.1)
    locks('Brow hair',[(254,137,160),(232,125,158),(214,113,158),(203,87,158)],6,11,3.4,[RED,GOLD,RED])
    for j in range(3):
        stroke('Malar',[(256-j*7,158+j,154,2),(246-7*j,155+j,154,4),
                        (233-8*j,149+j,154,3),(213-9*j,134+j,154,0)],BONE)
    locks('Beard',[(260,206,138),(256,218,139),(245,231,133),(251,256,120)],12,17,4,[MILK,GOLD])
    locks('Beard',[(249,183,147),(233,177,151),(214,164,149),(179,158,147)],8,13,3,[MILK,GOLD])
    for i, keys in enumerate([
        [(303,182,136,2.3),(323,192,135,1.9),(343,185,137,1.5),(344,163,140,1.25),
         (314,127,144,1.1),(302,102,147,.86),(314,76,148,.53),(345,62,138,.05)],
        [(292,179,151,2.5),(268,175,155,2.1),(245,181,159,1.9),(218,165,159,1.7),
         (182,161,150,1.52),(148,144,155,1.3),(108,151,156,.95),(62,134,147,.68),(24,153,134,0)],
        [(252,195,145,1.6),(230,197,148,1.3),(211,210,145,1.1),(184,199,137,.82),
         (153,208,130,.62),(120,202,126,0)]]):
        stroke('Whiskers',keys,('FFD186','FFFADB','FFDC88','FFF8D8'),n=12,steps=9,
               rig=lambda t:(0,t,i,0))


def limbs():
    # Shoulder, elbow, wrist, palm, local forward vector and hand scale.
    for anchor,keys,angle,size in [
        (283,[(52,184,32,18),(62,207,53,22),(91,202,67,16),(119,201,75,11),(133,213,80,13)],.98,1),
        (330,[(58,243,-22,16),(95,279,-12,15),(117,275,-1,11),(132,286,8,9)],.43,.7),
        (1150,[(519,267,-42,18),(487,276,-33,13),(461,244,-18,11),(448,247,-7,9)],2.21,.73),
        (979,[(497,415,34,18),(479,422,51,16),(455,408,65,11),(441,409,68,11)],2.17,.84)]:
        arm = Arc(keys,100)
        def weight(s):
            return (anchor,max(0,min(1,s/arm.length)),anchor*.007,0)
        armour(arm,'Limb',22,14,weight)
        pos = V(keys[-1][:3])
        gem('Palm',*pos,16*size,13*size,10*size,('171420','483533','7F5B3B'),angle,'Ink',weight(arm.length))
        def hand(f,l,h):
            return pos+V((cos(angle)*f-sin(angle)*l,sin(angle)*f+cos(angle)*l,h))*size
        for i in range(4):
            side = i-1.5
            reach = [22,32,31,19][i]
            def drive(t):
                return (anchor,1,anchor*.007,side*t)
            finger = [(2,side*5,1,6.8),(11,side*10,4,5.2),(reach*.74,side*15,5,6.2),
                      (reach,side*18,3,4.5)]
            rows = [(*hand(f,l,z),w*size) for f,l,z,w in finger]
            stroke('Toes',rows,('241A20','695140','221C21','594135','201720'),'Ink',
                   depth=.95,n=14,rig=drive)
            for j,(f,l,z,w) in enumerate(finger[1:]):
                gem('Knuckles',*hand(f,l,z),w*size,w*size,w*size,
                    ('150F1C','362B29','826042'),rig=drive((j+1)/3),n=12)
                stroke('Cuffs',[(*hand(f-2,l-w,z+2),.45),(*hand(f-2,l,z+w),1.3*size),
                                (*hand(f-2,l+w,z+1),.1)],GOLD,rig=drive((j+1)/3))
            bend = 1 if i<3 else -1
            nail = [(reach-2,side*18,4,4.4),(reach+6,side*18+2*bend,3,4.1),
                    (reach+14,side*18+9*bend,0,2.6),(reach+17,side*18+15*bend,-3,.03)]
            stroke('Talons',[(*hand(f,l,z),w*size) for f,l,z,w in nail],
                   ('EABD74','735335','2C1E21','0A0911'),'Gilt',n=14,rig=drive(1))
            stroke('Glint edge',[(*hand(f,l-w*.48*bend,z+.72*w),w*size*.22) for f,l,z,w in nail],
                   BONE,rig=drive(1))
        for j in range(3 if anchor in (283,1150) else 0):
            p = V(keys[1][:3])+UP*keys[1][3]*.75
            stroke('Elbow fire',[(*p,4),(*(p+V((-8,6+j*4,2))),3),
                   (*(p+V((-21,13+j*4,1))),2),(*(p+V((-30,9+j*7,-6))),.05)],
                   RED,'Ember',rig=weight(arm.length*.39))


def animate(meshes, phase):
    """Evaluate the travelling bend and the secondary motions from bind space."""
    phase = (phase % tau) + .128
    for mesh, (x,y,z) in meshes:
        part = mesh.name.split('.')[0]
        if part=='Mist':
            coords = x+7*np.sin(phase+y*.023),y+1.9*np.cos(phase+x*.03),z
        elif part=='Sol':
            pulse = 1+.014*np.sin(phase-.7)
            coords = (8+(x-8)*pulse,-38+(y+38)*pulse,z)
        else:
            bind = np.empty(len(x)*4,dtype='f')
            mesh.color_attributes['Motion'].data.foreach_get('color',bind)
            s,w,delay,fan = bind.reshape(-1,4).T
            wave = phase-s*.008
            # Advect the coil along the arc, then expand successive quadrants.
            a = .046*np.sin(phase-.6)+.026*np.sin(wave)
            breath = .025*np.cos(wave)
            dx = -y*a+x*breath
            dy = x*a+y*breath
            dz = 10*np.cos(wave-.8)
            if part in ('Mane','Silk','Crest','Whiskers','Beard','Brow hair'):
                beat = 2*phase-4*w-.29*delay-.006*s
                amp = {'Whiskers':14,'Beard':5,'Brow hair':2.5}.get(part,7)
                dx += amp*w*np.cos(beat)
                dy += amp*w*np.sin(beat)
                dz += amp*w*np.sin(beat+.7)
            elif part in ('Limb hide','Limb scales','Elbow fire','Palm','Toes','Knuckles','Cuffs','Talons','Glint edge'):
                beat = phase-delay
                dx += w*12*np.sin(beat)+fan*3*np.cos(beat)
                dy += w*11*np.cos(beat)+fan*1.7*np.cos(beat)
                dz += w*13*np.cos(beat+.7)
            coords = x+dx,y+dy,z+dz
        mesh.vertices.foreach_set('co',np.column_stack(coords).astype('f').ravel())
        mesh.update()


def vapour():
    """Short cloud scrolls in front of the lower limb of the sun."""
    for x,y,z,sign,size in [(110,347,48,1,.87),(476,340,35,-1,.76),(188,408,60,1,1.05)]:
        def ribbon(points, shade):
            rows = [(x+sign*a*size,y+b*size+3*sin(a*.049+x),z+dz,r*size*.77) for a,b,dz,r in points]
            stroke('Mist',rows,shade,'Ember',n=12,steps=5,depth=.69)
        shade = ('AC4733','E48446','F7C686','F5B156','A63B1B')
        ribbon([(-82,-6,0,0),(-52,-6,0,1),(-29,-10,0,2),(-13,-7,0,4),
                (10,1,0,5),(40,4,0,2.6),(64,1,0,1.6),(89,5,0,.8),(154,8,0,0)],shade)
        ribbon([(-21,3,1,0),(6,4,1,2),(23,5,2,3.4),(30,-3,3,3),
                (25,-9,3,2),(19,-7,3,1.6),(24,-5,3,0)],shade)
        ribbon([(-43,-7,2,0),(-19,-10,2,3),(-4,-19,3,4),(7,-12,3,4),
                (3,-6,4,2.5),(-3,-8,4,1.6),(0,-12,4,0)],shade)
        ribbon([(4,14,0,0),(47,11,0,1.1),(77,14,0,1.4),(114,13,0,0)],shade)
        ribbon([(37,1,1,0),(51,-5,1,2),(76,-6,2,1),(90,-4,3,0)],shade)
