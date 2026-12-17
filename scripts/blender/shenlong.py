"""Right-facing Shenlong. Sculpt along -X from the skull to the tail.
Layout Y points down on the drawing plane. Reflect once into Blender XY.
"""
from collections import defaultdict
from functools import lru_cache
from math import cos, sin, pi, tau
from random import Random

import bpy
import numpy as np
from mathutils import Vector as V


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
        self.xyz.append((p[0], -p[1], p[2]))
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
        bind = np.asarray(self.xyz, dtype='f')
        posed = pose(name, bind.T, np.asarray(self.weights, dtype='f').T, 0)
        data.from_pydata(posed.tolist(), [], self.faces)
        layer = data.attributes.new('Bind', 'FLOAT_VECTOR', 'POINT')
        layer.data.foreach_set('vector', bind.ravel())
        data.polygons.foreach_set('use_smooth', np.ones(len(self.faces), dtype=bool))
        for attr, values in [('Pigment', self.rgb), ('Motion', self.weights)]:
            layer = data.color_attributes.new(name=attr, type='FLOAT_COLOR', domain='POINT')
            layer.data.foreach_set('color', np.asarray(values, dtype='f').ravel())
        data.color_attributes.active_color_index = 0
        material = shader(finish)
        bs = material.node_tree.nodes['Principled BSDF']
        if finish in ('Ember', 'Honey'):
            tree = material.node_tree
            tree.links.new(bs.inputs['Base Color'].links[0].from_socket, bs.inputs['Emission Color'])
            bs.inputs['Emission Strength'].default_value = dict(Ember=.08, Honey=2.2)[finish]
        if finish == 'Ink':
            bs.inputs['Specular IOR Level'].default_value = .19
        data.materials.append(material)
        obj = bpy.data.objects.new(name, data)
        col.objects.link(obj)
        obj.parent = root
        obj['form'] = name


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
        return 3.55 + .15*sin(s*.019) + .065*cos(s*.035)

    def point(s, theta, dr):
        p,_,a,b,r = arc.frame(s)
        return p+(a*cos(theta)+b*sin(theta))*(r+dr*r/36)

    def under(s,theta):
        return belly and 0 <= (theta-roll(s))%tau < 3.52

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
            rim = mid.lerp(color('C79661'),rng.uniform(.12,.38))
            start = len(plates.xyz)
            for size,h in ((1.05,-.8),(.96,.19),(.83,.52),(.38,1.46),(.02,2.0)):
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
                    a = roll(s)+3.62*v-.05
                    c = paint(BELLY,tint)*(.63+.35*sin(pi*v)**.45)
                    ventral.point(point(s,a,h+.42*sin(v*5*pi)+1.4*(1-sin(pi*v))**4),c,drive(s))
            # An open strip across the belly. Increasing angle then distance.
            for k in range(start,start+5*23,23):
                for j in range(k,k+22):
                    ventral.faces.append((j,j+23,j+24,j+1))


def locks(name, keys, count, spread, width, palette, anchor=0, travel=0):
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
            if travel:
                p.z += 6*sin(t*pi*.85)
            rows.append((*p,r*(.94+.21*sin(15*t+phase))*(1-t**1.46)))
        stroke(name,rows,pal,'Ember' if pal not in (GOLD,MILK) else 'Silk',
               n=12,steps=3,depth=.56,streak=.48,flute=.085,
               rig=lambda t:(anchor+travel*t,t,phase,0))


WINE = ('370719','670919','A10B19','D31D1B','7B0B16')
FLAME = ('65091A','C11318','FF3722','D9130F','FF7135')


def dorsal(arc):
    # Alternate long swept blades and short flame tips, in three ranks.
    for i in range(56):
        start = 85+11*i
        taper = min(1, arc.frame(start)[4]/35)
        for layer in range(3):
            width = rng.uniform(4.1,7.3)*taper
            length = rng.uniform(58,126)*taper**.7
            phase = rng.uniform(0,tau)
            high = rng.uniform(16,34)*min(1,start/240)
            palette = [WINE, RED, FLAME][layer]
            if layer == 2 and i%7 == 4:
                palette, width = MILK, width*.55
            keys = []
            for j in range(11):
                t = j/10
                s = start+length*t
                r = arc.frame(s)[4]
                h = r*.78 + (high*sin(t*pi*.62)**.84+9*t*sin(t*7+phase)+11*t)*taper
                angle = pi-(.72+.26*layer+.105*sin(5*t+phase))
                keys.append((-s,-h*cos(angle),h*sin(angle),
                             width*(1-t)**.91*(1+.24*sin(t*9+phase))))
            stroke('Crest',keys,palette,'Ember',steps=3,n=12,depth=.64,streak=.41,
                   rig=lambda t:(start+t*length,t,phase,0))

    # A broad, split flame fan. Each strand follows its own station on the tail.
    for i in range(-2,3):
        end = 938-abs(i)*22
        keys = [(-710,0,0,11),(-770,7*i,2,14),(-831,16*i,6,11),
                (-884+12*abs(i),20*i,4,6),(-end,20*i-9,-5,.75)]
        stroke('Tail',keys,RED if i else FLAME,'Ember',n=16,steps=9,streak=.3,
               rig=lambda t:(-spline(keys,t)[0],t,i,0))
    for i in range(-3,4):
        k = abs(i)
        keys = [(-698,0,0),(-752,6*i,9-3*k),(-813,12*i-7,18-6*k),
                (-865+10*k,18*i,10-9*k),(-922+21*k,20*i+6,-8-8*k)]
        locks('Tail',keys,8,21,9.5-k*.74,[WINE,RED,FLAME,RED,MILK if k==1 else WINE],
              698,224-21*k)


def crown(sign):
    def line(name, rows, palette, **kw):
        stroke(name,[(x,sign*y,z,r) for x,y,z,r in rows],palette,**kw)

    # The outer tines rise above the mane in both projections.
    beams = [
        [(8,25,32,12),(-23,38,54,10),(-56,47,70,8),(-89,66,77,6),
         (-125,71,86,4),(-152,90,103,.05)],
        [(-23,37,53,7),(-37,58,61,5),(-46,78,73,3),(-63,91,87,.02)],
        [(-58,48,70,6),(-79,45,85,4),(-93,34,98,2.6),(-115,32,109,.04)],
        [(-88,65,78,5),(-98,85,89,3.2),(-117,100,95,.03)],
        [(-122,71,85,3),(-142,66,94,2),(-161,70,102,.02)]]
    for beam in beams:
        line('Antler',beam,GOLD,finish='Gilt',n=20,steps=7,flute=.092,streak=.32)
        line('Ivory ridge',[(x,y,z+.76*r,r*.2) for x,y,z,r in beam],BONE,steps=7)
    for x,y,z,r in beams[0][1:4]:
        line('Burr',[(x-4,y-r,z,1),(x,y,z+r,r*.26),(x+3,y+r,z,1)],MILK)
    line('Ear',[(9,39,8,8),(-12,57,19,13),(-31,66,18,8),(-54,81,26,.1)],GOLD,n=18)
    line('Ear velvet',[(0,49,15,1),(-14,58,28,7),(-42,74,26,.1)],'702222')
    for keys,count,spread,width,palette in [
        ([(20,32,9),(-22,58,9),(-70,68,3),(-126,61,-3),(-183,85,8)],19,46,9,[WINE,RED,FLAME,RED]),
        ([(7,24,25),(-44,33,34),(-99,43,42),(-142,27,35),(-188,43,47)],15,36,8,[RED,WINE,RED,FLAME]),
        ([(14,38,-7),(-14,62,-11),(-65,86,-8),(-108,87,-22),(-137,111,-31)],11,23,6,[RED,FLAME,WINE]),
        ([(33,39,13),(0,58,19),(-52,72,23),(-88,67,20),(-147,94,14)],7,15,4,[GOLD,MILK,MILK])]:
        locks('Mane',[(x,sign*y,z) for x,y,z in keys],count,spread,width,palette)


def face():
    ivory = ('AA5D28','EAB264','FFE9B6','FFF8DE')
    for sign in (-1,1):
        crown(sign)
    locks('Mane',[(10,0,30),(-38,0,55),(-83,0,51),(-145,0,62),(-186,0,50)],
          15,41,9,[WINE,RED,FLAME,RED])
    stroke('Skull',[(-54,0,1,35),(-15,0,5,50),(18,0,8,47),(50,0,10,33),
                    (70,0,9,21),(97,0,9,24),(117,0,13,15)],ivory,n=36,depth=.82)
    stroke('Chin',[(14,0,-13,32),(55,0,-32,24),(84,0,-49,20),(104,0,-51,18),
                   (111,0,-49,6)],ivory,n=24,depth=.47)
    stroke('Throat',[(24,0,-9,31),(49,0,-19,28),(78,0,-32,24),(101,0,-41,16)],
           ('360915','600D21','A31424'),depth=.57,n=20)
    stroke('Tongue',[(58,0,-21,14),(87,0,-33,14),(105,0,-44,7)],('850A1D','F54243','FF8A75'),depth=.45)
    stroke('Nose',[(83,0,15,13),(103,0,16,24),(118,0,16,21),(126,0,11,6)],
           ('B36936','DD9948','FBD981','77432C'),depth=.62,n=28)
    # Layer swept forehead plates in a central chevron.
    for j in range(4):
        stroke('Forehead',[(54-13*j,0,32+3*j,1),(37-13*j,0,37+3*j,10+j),
               (20-14*j,0,43+3*j,6),(-3-13*j,0,53+3*j,.04)],GOLD,depth=.55,flute=.13)
    for sign in (-1,1):
        def line(name, rows, palette, **kw):
            stroke(name,[(x,sign*y,z,r) for x,y,z,r in rows],palette,**kw)
        def oval(name,x,y,z,w,h,d,ink,angle=0,finish='Silk'):
            gem(name,x,sign*y,z,w,h,d,ink,angle*sign,finish)
        # An open mouth with splayed canines visible outside the muzzle from above.
        line('Jaw',[(15,32,-12,12),(50,29,-29,9),(81,25,-49,8),(103,18,-51,7),(111,5,-50,2)],ivory)
        line('Gums',[(33,30,-7,8),(61,25,-5,6),(89,27,-3,6),(109,21,0,6),(119,9,1,4)],'751222')
        for x,y,h in [(48,30,14),(60,27,18),(71,26,13),(81,27,16),(93,27,25),(104,24,13),(113,17,18)]:
            line('Fangs',[(x,y,-3,4.6),(x-1,y+6,-h*.54,3.2),(x-6,y+13,-h,.04)],BONE,n=14)
        for x,y,h in [(59,30,9),(74,29,13),(88,26,12),(101,21,16)]:
            z = -46+max(0,80-x)*.58
            line('Fangs',[(x,y,z,3.6),(x+1,y+2,z+h*.65,2),(x+5,y+3,z+h,.03)],MILK)
        line('Lip',[(32,33,2,8),(60,25,3,6),(83,25,4,7),(104,22,5,7),(121,9,6,3)],ivory,n=18)
        oval('Nostril',111,13,28,7,4.6,3,'261421',-.36)
        line('Nasal curl',[(101,16,26,1),(104,9,31,3),(113,6,32,2.8),(120,12,27,.3)],MILK)
        for j in range(4):
            x = 59+8*j
            line('Bridge',[(x,0,30,1),(x-4,9,30,3),(x-7,21,19,.12)],GOLD)
        oval('Socket',40,33,29,21,11,7,'300F18',-.44,'Ink')
        oval('Socket',41,37,20,15,7,12,'2D1019',-.3,'Ink')
        oval('Eye',43,40,22,9,5,11,'FF9307',-.36,'Honey')
        oval('Pupil',46,43,22,1.8,2.4,7,'36151C')
        oval('Eye',43,34,34,12.4,7.6,4,'FF7900',-.43,'Honey')
        oval('Fire',45,33,37,7.5,5.5,2,'FFC515',-.43,'Honey')
        oval('Pupil',48,32,39,2.3,5.2,1.1,'210E16',-.16)
        oval('Glint',44,31,40,2,2,1,'FFFBDE',0,'Spark')
        line('Eyelid',[(12,37,27,2),(30,46,31,4),(47,42,32,2.6),(60,29,31,.1)],GOLD)
        line('Brow',[(66,25,26,1),(50,21,36,6),(27,25,43,9),(5,37,44,7),
                     (-19,47,46,.1)],('8A341A','FFD97C','FFF2BB','FFA63C','921812'),n=18,flute=.12)
        locks('Brow hair',[(45,20*sign,39),(20,23*sign,48),(-3,34*sign,49),(-33,37*sign,62)],7,13,3.6,[RED,GOLD,RED])
        for j in range(3):
            line('Malar',[(55-j*10,32+j*5,12,2),(30-11*j,45+j*4,17,7),
                          (4-12*j,46+j*6,20,5),(-15-12*j,38+j*9,29,.1)],BONE)
        locks('Beard',[(99,9*sign,-52),(83,19*sign,-66),(57,28*sign,-70),(32,47*sign,-85)],8,13,4,[MILK,GOLD])
        for i,rows in enumerate([
            [(105,22,13,3.3),(135,41,21,2.9),(147,73,35,2.4),(127,103,41,2),
             (84,118,35,1.8),(33,119,19,1.5),(-15,139,16,1.2),(-44,164,9,.72),(-87,162,8,.08)],
            [(86,27,10,2.8),(66,49,11,2.3),(22,67,15,2),(-12,94,18,1.6),
             (-62,107,11,1.25),(-95,109,1,.84),(-127,131,-16,.05)]]):
            line('Whiskers',rows,('FFD186','FFFADB','FFDC88','FFF8D8'),n=14,steps=10,
                 rig=lambda t:(0,t,sign*(i+1),0))


def foot(pos, size, sign, angle, spread, reach, weight, front):
    """Three arched digits and a low, opposing hallux in the palm's own plane."""
    forward = V((cos(angle), sign*sin(angle), 0))
    across = V((-sin(angle), sign*cos(angle), 0)) * (1 if front else -1)

    def hand(f, l, h):
        return pos + (forward*f + across*l + UP*h)*size

    def sweep(name, rows, inks, rig, finish='Ink', **kwargs):
        stroke(name, [(*hand(f,l,h),w*size) for f,l,h,w in rows],
               inks, finish, rig=rig, **kwargs)

    gem('Palm', *pos, 18*size, 16*size, 10*size, ('100F17','29252B','44332E'),
        sign*angle, 'Ink', weight, n=32)
    # Each ray starts under the palm. Keep the last joint proud of the
    # fingertip so that the horn grows under a projecting dark cuticle.
    rays = [
        [(-6,-6,0,7),(-3,-14,1,6.1),(-2,-21,3,5.4),(1,-26,2,5.9),(5,-29,0,4.1)],
        [(0,-5,1,7.6),(11,-9,4,6.9),(18,-12,6,5.8),(25,-12,6,6.1),(29,-11,4,4.4)],
        [(-2,1,2,8),(12,2,6,7.1),(22,5,9,5.8),(30,6,8,6.4),(35,6,5,4.6)],
        [(-5,6,1,7.7),(5,12,4,6.3),(11,18,6,5.3),(18,22,5,5.8),(23,23,3,4.2)],
    ]
    horn = ('724126','D69246','FFDA86','FFF2C5','FFFFEB')
    scute = ('14101B','35313A','645345','3B3435','191722')
    for j in (-1,0,1):
        sweep('Tendons',[(-15,j*4,6,1),(-6,j*6,9,3.6),(3,j*7,10,3),
                         (12,2+j*10,8,1)],scute, weight, depth=.52, flute=.1)

    for i, ray in enumerate(rays):
        fan = (-1.1,-.56,.18,1)[i]
        def drive(t):
            return (*weight[:3], fan*t)

        finger = [(f*(1+(reach-1)*j/4), l*(1+(spread-1)*j/4), z, w*(.84 if j==2 else 1))
                  for j,(f,l,z,w) in enumerate(ray)]
        sweep('Toes', finger, ('171620','342F35','241E28','553F34','211921'), drive,
              n=16, steps=6, depth=.94)
        # Lapped convex plates follow the local knuckle tangent, including
        # the base of the thumb where the tendon turns around the wrist.
        for t in (.18,.32,.57,.76,.89):
            f,l,z,w = spline(finger,t)
            u,v = spline(finger,t+.05)[:2]
            a = V((u-f,v-l)).normalized()
            r = w*(.81 if t in (.32,.89) else .96)
            def ridge(dx,dy,dz,width):
                return (f+dx*a.x-dy*a.y,l+dx*a.y+dy*a.x,z+dz,width)
            rows = [ridge(-1,-r,.12*w,.18),ridge(-.6,-r*.6,.76*w,2.1),
                    ridge(1.6,0,.98*w,2.6),ridge(-.6,r*.6,.76*w,2.1),ridge(-1,r,.12*w,.18)]
            sweep('Knuckles',rows,scute,drive(t),n=12,steps=3,depth=.66)
            if t in (.32,.76):
                bevel = [ridge(-1,-.78*r,.74*w,.08),ridge(1,-.47*r,.94*w,.52),
                         ridge(2.9,0,1.14*w,.73),ridge(1,.5*r,.93*w,.44),ridge(-1,.8*r,.6*w,.03)]
                sweep('Scute rim',bevel,('553824','C38947','EDC987','916035','402A23'),
                      drive(t),'Gilt',n=8,steps=3)
        # Broad root, convex dorsal ridge, scooped inner edge and hooked tip.
        f,l,z,w = finger[-1]
        turn = 1 if i==0 else -1
        tilt = (-.50,-.26,.11,.33)[i]
        length = (.94,.87,1.10,.89)[i]
        def claw(x,y,h,r):
            y *= turn
            return (f+length*(x*cos(tilt)-y*sin(tilt)),
                    l+length*(x*sin(tilt)+y*cos(tilt)), z+h, r)
        nail = [claw(-3,0,.2,w*.85),claw(3,.2,.4,w*1.04),claw(11,1.7,-1,3.7),
                claw(17,6,-4,2.35),claw(20,11,-8,1.18),claw(20.4,17,-13,.035)]
        sweep('Talons',nail,horn,drive(1),'Gilt',n=20,steps=6,depth=.86,flute=.045,streak=.15)
        edge = [(x,y,h+.79*r,.17*r) for x,y,h,r in nail]
        sweep('Glint edge',edge, BONE, drive(1),'Silk',n=8,steps=6)


def limbs():
    # Independent flexion, wrist bearings and toe splay on the two sides.
    # The shoulder / thigh begins inside the trunk. The forearm and shin
    # taper into a narrow carpus before the palm fans out.
    # The front palm offsets preserve the original bounding-box centre
    # for both orthographic cameras, including the half-pixel alignment.
    for anchor, sign, size, angle, spread, reach, palm in [
            (322,-1,1.02,.84,1.05,1.03,(12,129.120645,-63)),
            (322, 1,1.02,.86,.99,.94,(-21,146,-73.865639)),
            (628,-1,.92,2.36,.94,.96,(-35,135,-50)),
            (628, 1,.92,2.28,1.04,.99,(-38,147,-55))]:
        front = anchor == 322
        x,y,z = palm
        if front:
            elbow = -36 if sign<0 else -45
            path = [(1,15,-3,18),(-5,43,-8,23),(-22,.48*y,-20,19),
                    (elbow+3,.61*y,-30,14),(elbow,.70*y,-36,15),(elbow+9,.80*y,-45,16),
                    (x-19,y-13,z+9,9),(x-9,y-6,z+2,11.5),(x,y,z,13)]
        else:
            knee = 19 if sign<0 else 34
            path = [(0,15,-2,16),(8,38,-6,24),(knee,60,-15,22),
                    (knee,.58*y,-24,16),(.32*knee,.69*y,-30,14),(-11,.77*y,-37,16),
                    (x+15,y-16,z+7,10),(x+8,y-7,z+3,11),(x,y,z,13)]
        keys = [(-anchor+u*size,sign*v*size,h*size,r*size) for u,v,h,r in path]
        arm = Arc(keys,160)
        delay = anchor*.011+sign*1.15
        def weight(s):
            return (anchor,max(0,min(1,s/arm.length)),delay,0)
        armour(arm,'Limb',27,16,weight)
        foot(V(keys[-1][:3]),size,sign,angle,spread,reach,weight(arm.length),front)
        # Sweep the elbow tuft back along the joint in unequal, curved locks.
        station = 4
        p = V(keys[station][:3])+UP*keys[station][3]*.64
        for j, length in enumerate((32,45,38,26)):
            fl = j-1
            def tuft(dx,dy,dz,r):
                return (*(p+V((-dx,sign*dy,dz))*size),r*size)
            stroke('Elbow fire',[tuft(-4,fl*3,0,2),tuft(7,fl*4,5,4),
                   tuft(.46*length,fl*6+3,8,3.2),tuft(.74*length,fl*7+2,6,1.84),
                   tuft(length,fl*8-3,1,.04)],RED,'Ember',depth=.56,
                   rig=weight(arm.lengths[station*20]))


LEGS = {'Limb hide','Limb scales','Elbow fire','Palm','Toes','Knuckles','Tendons','Scute rim','Talons','Glint edge'}
HAIR = {'Mane':12,'Crest':6,'Tail':8,'Whiskers':16,'Beard':6,'Brow hair':3}


def spine(s, phase):
    # A wave travels from the neck to the tail. Give its slopes less
    # horizontal space than its crests to limit stretching at the turns.
    u = np.clip(s/218,0,1)
    e = u*u*(3-2*u)
    a = s*(tau/555)-.88-phase
    x = -.77*s+7*e*np.clip((940-s)/150,.12,1)*np.sin(2*a)
    y = 84*e*np.sin(a)+6*(1-e)*np.sin(phase)
    z = 31*(np.cos(.014*s-phase)-1)
    return x,y,z


def pose(part, bind, motion, phase):
    x,y,z = bind
    s,w,delay,fan = motion
    cx,cy,cz = spine(s,phase)
    ax,ay,_ = spine(s-.5,phase)
    bx,by,_ = spine(s+.5,phase)
    angle = np.arctan2(ay-by,ax-bx)
    x = x+s
    if part == 'Tail':
        angle = angle*(1-.78*w)
    if part in ('Antler','Ivory ridge','Burr'):
        z = z+np.maximum(0,-x)*.14
    if part in LEGS:
        # Blend the limb stroke from the fixed socket to the moving wrist.
        # Fan the outer digits across the palm, then curl them underneath.
        beat = phase-delay-.55*w
        side = np.sign(y)
        front = s<400
        angle = np.where(front,.30,.36)*angle + .05*w*np.cos(beat)
        # On the inside bend fold the leading arm back clear of the mane.
        angle += np.where(front & (side>0), .225*(1-np.cos(phase-.87)), 0)
        opening = fan*np.cos(beat-.6)
        x += 9*w*np.sin(beat)+np.where(front,-2.1,2.1)*opening
        y = y+side*(5*w*np.cos(beat)-2.3*opening)
        z = z+10*w*np.cos(beat+.7)+3*np.abs(fan)*np.sin(beat-.6)
    elif part in HAIR:
        beat = 2*phase-4*w-.29*delay-.009*s
        amp = HAIR[part]*w
        y = y+amp*np.sin(beat)
        z = z+amp*np.sin(beat+.7)
    ca,sa = np.cos(angle),np.sin(angle)
    return np.column_stack((cx+x*ca-y*sa,cy+x*sa+y*ca,cz+z)).astype('f')


def sculpt(col, root, shader):
    global parts,rng
    parts,rng = defaultdict(Surface),Random(418)
    arc = Arc([(-i*100,0,0,r) for i,r in enumerate([40,45,46,43,40,37,33,25,2])],800)
    armour(arc,'Spine',152,26,lambda s:(s,0,0,0),True)
    rng.seed(885)
    dorsal(arc)
    face()
    limbs()
    for (name,finish),batch in parts.items():
        if batch.xyz:
            batch.finish(name,finish,col,root,shader)
    parts.clear()


def animate(meshes, phase):
    for mesh,_ in meshes:
        bind = np.empty((len(mesh.vertices),3),dtype='f')
        motion = np.empty((len(mesh.vertices),4),dtype='f')
        mesh.attributes['Bind'].data.foreach_get('vector',bind.ravel())
        mesh.color_attributes['Motion'].data.foreach_get('color',motion.ravel())
        points = pose(mesh.name.split('.')[0],bind.T,motion.T,phase%tau)
        mesh.vertices.foreach_set('co',points.ravel())
        mesh.update()
