"""Nine hand-shaped swimmers. Run with Blender 4.5 in background mode."""
import bpy
import os
import subprocess
import json
import tempfile
from pathlib import Path
from math import pi, sin, cos, sqrt, atan2, radians
from mathutils import Vector
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/renders'
BLEND = ROOT / 'assets/blender/bigfish-assets.blend'
OUT.mkdir(parents=True, exist_ok=True)
BLEND.parent.mkdir(parents=True, exist_ok=True)
NAMES = '蝌蚪 青蛙 金鱼 石斑鱼 鲨鱼 鲸鱼 蛟龙 鲲 鹏'.split()
IDS = 'tadpole frog goldfish grouper shark whale jiaolong kun peng'.split()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.cycles.seed = 14
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.file_format = 'PNG'
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('Lagoon')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.59,.7,.92,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .68
INK, DARK, WHITE, ICE = '11203C','090F24','FFFAEA','BEF6FF'
GOLD, LEMON, ORANGE, RED = 'FFB52D','FFF18B','FA691D','CB293D'
TEAL, MINT, SEA = '079B9B','57FADB','114674'
SIDES = (1,-1)

@lru_cache(None)
def rgb(h):
    return tuple(((int(h[k:k+2],16)/255+.055)/1.055)**2.4 for k in (0,2,4))+(1,)

def mix(a,b,t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))

def ramp(stops,u):
    if isinstance(stops,str):
        return rgb(stops)
    for (a,c),(b,d) in zip(stops,stops[1:]):
        if u<=b:
            return mix(rgb(c),rgb(d),max(0,(u-a)/(b-a)))
    return rgb(stops[-1][1])

@lru_cache(None)
def shader(finish):
    m = bpy.data.materials.new(finish)
    m.use_nodes=True
    n=m.node_tree.nodes
    bs=n['Principled BSDF']
    attr=n.new('ShaderNodeVertexColor')
    attr.layer_name='Pigment'
    attr.location=(-530,300)
    m.node_tree.links.new(attr.outputs[0],bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value={'Lacquer':.21,'Gilt':.32,'Silk':.43,'Pearl':.32}.get(finish,.5)
    if finish=='Gilt':
        bs.inputs['Metallic'].default_value=.36
    if finish=='Spark':
        bs.inputs['Emission Color'].default_value=(1,1,1,1)
        bs.inputs['Emission Strength'].default_value=1
    if finish=='Lacquer':
        bs.inputs['Specular IOR Level'].default_value=.15
    return m

# Each ring is oriented in the local vertical and depth planes.
def mesh(name,kind,verts,colors,n,finish):
    faces=[tuple(reversed(range(n)))]
    for i in range(0,len(verts)-n,n):
        for j in range(n):
            a=i+j
            b=i+(j+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple(range(len(verts)-n,len(verts))))
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.polygons.foreach_set('use_smooth',[True]*len(faces))
    c=data.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    c.data.foreach_set('color',[k for col in colors for k in col])
    data.materials.append(shader(finish))
    o=bpy.data.objects.new(name,data)
    col.objects.link(o)
    o.parent=root
    o['form']=kind
    return o

def oval(name,x,y,z,w,d,h,c,tilt=0,finish='Silk',n=32):
    v=[]; colors=[]
    for i in range(n//2+1):
        a=(i/(n//2)-.5)*(pi-.002)
        pigment=ramp(c,sin(a))
        for j in range(n):
            b=2*pi*j/n
            v.append((w*cos(a)*cos(b),d*cos(a)*sin(b),h*sin(a)))
            colors.append(pigment)
    o=mesh(name,'椭球',v,colors,n,finish)
    o.location=(x,y,z)
    o.rotation_euler.y=-radians(tilt)
    return o

def sample(rows,u):
    k=min(int(u),len(rows)-2)
    t=u-k
    return tuple(b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)))
                 for a,b,c,d in zip(rows[max(k-1,0)],rows[k],rows[k+1],rows[min(k+2,len(rows)-1)]))

def sweep(name,rows,c,finish='Silk',body=False,n=16,steps=6):
    # x, y, z, profile radius, depth radius
    # Preserve long silhouettes on the larger models.
    n=round(n*{'shark':1.74,'whale':2.05,'kun':1.26,'peng':1.48}.get(current,1)/4)*4 if n>=16 else n
    v=[]; colors=[]
    count=(len(rows)-1)*steps
    rr=[sample(rows,i/steps) for i in range(count+1)]
    for i,(x,y,z,h,d) in enumerate(rr):
        a,b=rr[max(0,i-1)],rr[min(count,i+1)]
        theta=0 if body is True else atan2(b[2]-a[2],b[0]-a[0])
        pigment=ramp(c,i/count)
        for j in range(n):
            ang=2*pi*j/n
            dz=max(.001,h)*sin(ang)
            v.append((x-sin(theta)*dz,y+max(.001,d)*cos(ang),z+cos(theta)*dz))
            colors.append(ramp(c,sin(ang)) if body else pigment)
    mesh(name,'躯干放样' if body else '变截面扫掠',v,colors,n,finish)
    if body is True:
        def surface(x,z):
            for p,q in zip(rr,rr[1:]):
                if p[0]<=x<=q[0]:
                    _,_,zc,h,d=mix(p,q,(x-p[0])/(q[0]-p[0]))
                    return d*sqrt(max(0,1-((z-zc)/h)**2))
            return 0
        return surface

def body(rows,c):
    return sweep('Mantle',[(x,0,z,h,d) for x,z,h,d in rows],c,body=True,n=80,steps=9)

def leaf(name,pts,c,y=0,fat=.34,finish='Silk'):
    sweep(name,[(x,y if len(pt)==3 else pt[3],z,r,r*fat) for pt in pts for x,z,r in [pt[:3]]],c,finish,n=20)

def line(pts,c,r=.035,y=0,name='Fillet',finish='Silk'):
    sweep(name,[(p[0],p[2] if len(p)>2 else y,p[1],r*(.3 if i in (0,len(pts)-1) else 1),
                 r*(.3 if i in (0,len(pts)-1) else 1)) for i,p in enumerate(pts)],c,finish,n=10)

def facial(surf,coords,c,r=.035,offset=.01,name='Smile'):
    for s in SIDES:
        line([(x,z,s*(surf(x,z)+offset)) for x,z in coords],c,r,name=name)

def eye(x,d,z,r,iris=GOLD,outer=INK):
    for s in SIDES:
        def disc(name,dx,dz,depth,w,t,h,c,finish='Silk'):
            oval(name,x+dx*r,s*(d+depth*r),z+dz*r,w*r,t*r,h*r,c,finish=finish,n=32 if w>.2 else 16)
        disc('Socket',0,0,0,1.09,.51,1.11,outer)
        disc('Iris',.022,.01,.16,.976,.47,.985,[(-1,LEMON),(0,iris),(1,ORANGE)],'Pearl')
        disc('Pupil',.10,.066,.34,.772,.38,.81,[(-1,'234575'),(-.4,DARK),(1,'06112B')],'Lacquer')
        disc('Catchlight',.34,.40,.677,.205,.078,.21,WHITE,'Spark')
        disc('Glint',-.23,-.28,.655,.085,.046,.085,ICE,'Spark')

def dots(surf,pts,c):
    for x,z,r in pts:
        d=surf(x,z)
        for s in SIDES:
            oval('Dapple',x,s*d,z,r,.54*r,r*.89,c,n=16)

def tadpole():
    leaf('Veil',[(3.55,0,.12),(2.25,.35,.69),(1.13,.08,.54),(-.74,-.63,.38),(-1.67,-.42,.006)],
         [(0,'367FD1'),(.68,'50DDE1'),(1,ICE)],fat=.22)
    leaf('Tail',[(5,0,.75),(3,.13,.43),(1.85,.24,.22),(-.78,-.58,.088),(-1.67,-.42,.004)],
         [(0,INK),(1,'269ABA')],fat=.9)
    oval('Polliwog',6.57,0,.03,3.43,2.34,2.64,[(-1,'54D7EA'),(-.42,'244583'),(.3,'17294F'),(1,'4179B3')],n=64)
    def skin(x,z):
        return 2.34*sqrt(max(0,1-((x-6.57)/3.43)**2-((z-.03)/2.64)**2))
    eye(7.7,2.03,.42,1.15,'57EDFF')
    facial(skin,[(8.56,-.81),(8.87,-1),(9.21,-.97),(9.61,-.77),(9.81,-.68)],DARK,.079)
    dots(skin,[(5.06,.41,.19),(5.53,.8,.11),(5.55,.18,.12)],MINT)
    for s in SIDES:
        oval('Blush',6.7,s*2.17,-.96,.48,.12,.21,'FE7F83')

def frog():
    lime='98E53B'; jade='27B666'; moss='088958'
    oval('Torso',5.65,0,.04,2.73,1.65,1.76,[(-1,LEMON),(-.36,'E2FF79'),(-.32,jade),(1,lime)],9,n=48)
    oval('Throat',7.58,0,-.04,2.25,1.84,1.31,'FFF3A0',9)
    oval('Snout',7.57,0,.82,2.43,1.97,1.45,[(-1,jade),(1,lime)],4,n=48)
    for s in SIDES:
        delta=.55 if s==1 else 0
        oval('Turret',7.43+delta,s*1.12,1.92+delta*.53,1.34,1.07,1.39,lime)
        oval('Haunch',4.15+delta,s*1.14,-.27,1.86,1.06,.98,jade,-25)
        leaf('Shin',[(5.6+delta,-.94,.26),(4.77+delta,-1.42,.49),(2.35+delta,-1.19,.31),(1.87+delta,-1.24,.22)],lime,s*1.81,.95)
        leaf('Foreleg',[(7.04,.07,.37,s*1.36),(6.5,-.97,.47,s*1.67),(7.32+delta,-1.79,.24,s*1.9)],jade,fat=.98)
        for j in range(3):
            for x,z,dx,w in [(2.18,-1.24,-2+.26*j,.22),(7.22,-1.73,1.02-.19*j,.16)]:
                end=(x+dx+delta,z+.29-.42*j)
                leaf('Web',[(x+delta,z,.24),((x+delta+end[0])*.5,z-.13*j,.16),(*end,.107)],lime,s*1.87,.86)
                oval('Toe',end[0],s*1.87,end[1],w,.14,w*.86,'FFCD44',n=16)
        line([(7.12,.055,s*1.73),(7.71,-.16,s*1.82),(8.6,-.10,s*1.64),(9.49,.08,s*.97),(9.91,.41,0)],'472138',.065)
        oval('Nostril',9.47,s*1.18,1.22,.11,.091,.084,moss)
        oval('Cheek',6.54,s*1.81,.5,.47,.17,.24,'FF9766')
        for x,z in [(3.47,.05),(4.09,.13),(3.95,-.36)]:
            oval('Freckle',x,s*2.14,z,.18,.12,.17,moss,n=16)
    eye(7.7,1.97,2.03,1.03,LEMON)

def goldfish():
    verm='F33C17'
    fire=[(0,'C1242B'),(.47,ORANGE),(.79,GOLD),(1,'FFF3BD')]
    for s in SIDES:
        for j in range(4):
            sign=s
            leaf('Fan',[(3.94,0,.43),(2.73,sign*.55,.58),(1.75-j*.13,sign*(1.83-.52*j),.66,-.048*j),
                        (.75+.04*j,sign*(2.15-.67*j),.43,-.052*j),(.08+.06*j,sign*(2.49-.72*j),.005,-.04*j)],fire,fat=.38)
    leaf('Crown',[(7.87,1.19,.1),(6.65,2.17,.65),(5.55,2.49,.69),(4.23,2.62,.01)],fire)
    surf=body([(1.35,0,.012,.012),(2.33,0,.52,.43),(3.39,0,.55,.55),(4.52,0,1.23,1.07),(6.26,.07,2.06,1.7),(7.54,.16,2.09,1.83),(8.87,.14,1.69,1.46),(9.73,0,.92,.84),(9.94,.02,.01,.01)],
              [(-1,'FFF1A0'),(-.53,'FFE495'),(-.41,GOLD),(.01,'FF7912'),(.56,verm),(1,'FF9023')])
    for s in SIDES:
        leaf('Ventral',[(6.65,-1.08,.12),(5.65,-1.89,.54),(4.91,-2.46,.32),(4.19,-2.53,.01)],fire,.55*s)
        leaf('Paddle',[(6.79,-.07,.08,1.7*s),(6.14,-.58,.54,2*s),(5.28,-.89,.48,2.28*s),(4.61,-.72,.006,2.5*s)],fire,fat=.47)
        oval('Pout',9.73,s*.22,-.26,.31,.57,.2,'FB582B')
    eye(8.31,1.57,.45,.94)
    dots(surf,[(5.26,.62,.19),(5.94,.98,.17),(6.56,1.29,.13),(6.15,.51,.13)],LEMON)
    facial(surf,[(7.32,.08),(7.38,-.55),(7.76,-1.04),(8.29,-1.32)],'D74A1C',.048)
    facial(surf,[(9.03,-.37),(9.31,-.53),(9.62,-.53),(9.79,-.41)],'752642',.056,.095)


def grouper():
    aub='88334E'; coral='FF7650'; peach='FFC178'
    fin=[(0,aub),(.63,'F9563B'),(1,peach)]
    for j in range(7):
        t=(j-3)/3
        leaf('Paddle tail',[(2.54,0,.29),(1.24,t*.63,.4),(.42+.24*t*t,t*1.32,.39),(.03+.41*t*t,t*1.56,.012)],fin,fat=.56)
    for j in range(9):
        x=3.12+j*.52
        z=1.02+sin(j*.33)*1.12
        leaf('Spiny dorsal',[(x+.43,z-.72,.13),(x,z-.02,.44),(x-.42,z+.53+.07*j,.015)],fin)
    leaf('Anal fin',[(5,-.63,.11),(3.98,-1.47,.51),(2.58,-1.77,.02)],fin)
    surf=body([(1.44,0,.05,.04),(2.04,0,.59,.54),(2.96,0,1.04,.84),(4.41,.06,1.72,1.3),(6.53,.17,2.07,1.72),(7.89,.09,1.83,1.58),(9.32,-.22,1.25,1.16),(9.72,-.39,.38,.44),(9.74,-.4,.02,.02)],
              [(-1,'FFF0AD'),(-.5,peach),(-.15,coral),(.48,'C7514B'),(1,'823B59')])
    dots(surf,[(2.61,.2,.17),(3.08,-.37,.21),(3.45,.54,.23),(3.93,-.08,.28),(4.39,.84,.25),
               (4.95,.26,.19),(5.38,1.28,.32),(5.96,.65,.18),(6.28,1.61,.15),(6.81,1.03,.3),
               (6.97,.09,.17),(7.52,1.45,.17),(8.19,1.47,.116),(4.06,-.82,.15),(9.01,.29,.14)],'642A45')
    dots(surf,[(3.5,.04,.094),(4.7,.55,.1),(5.29,.78,.098),(6.42,.4,.12),(6.81,1.53,.09),(7.1,.49,.102)],'FFE398')
    for s in SIDES:
        for j in range(4):
            leaf('Scalloped fin',[(6.5,-.11,.125,s*1.63),(5.61,-.25-.23*j,.35,s*1.85),
                                  (4.68+j*.13,-.25-.34*j,.31,s*1.9),(4.25+j*.21,-.23-.38*j,.009,s*1.98)],fin)
        leaf('Pelvic',[(7.18,-1.21,.1),(6.49,-2,.41),(5.46,-2.33,.02)],fin,s*.73)
    eye(7.97,1.48,.55,.706)
    facial(surf,[(7.07,.28),(6.88,-.45),(7.2,-1.08),(7.83,-1.41)],aub,.08)
    for s in SIDES:
        for name,off,rad,color in [('Jaw',-.28,.26,'FFAA65'),('Upper lip',.16,.21,coral),('Gape',-.025,.103,'482138')]:
            leaf(name,[(7.62,-.56,.025,s*1.55),(8.34,-.85+off*.73,rad,s*1.32),
                        (9.16,-.68+off,rad*1.15,s*1.18),(9.68,-.37+off,rad*1.22,s*.78),
                        (9.88,-.32+off,rad,0),(10.056,-.32+off,.015,0)],color,fat=3.9 if name=='Gape' else 1.48)

def shark():
    steel='387DB7'; blue='244880'
    fin=[(0,'6EBACF'),(.48,steel),(.81,blue),(1,INK)]
    for sign in SIDES:
        k=1 if sign>0 else .8
        leaf('Sickle',[(2.47,0,.11),(1.64,.24*sign,.49),(1.01,1.31*sign*k,.365),(.05,2.76*sign*k,.004)],fin,fat=.53)
    leaf('Keel',[(6.54,.49,.44),(6.26,1.23,.75),(5.87,1.98,.51),(5.09,2.99,.009)],fin,fat=.52)
    leaf('Finlet',[(3.65,.4,.17),(3.26,.73,.25),(2.86,1.13,.005)],fin)
    leaf('Finlet',[(4.19,-.53,.15),(3.84,-.87,.25),(3.33,-1.23,.01)],fin)
    surf=body([(1.2,0,.21,.18),(2.1,0,.39,.44),(3.72,-.06,.76,.68),(5.88,0,1.33,1.18),
               (7.46,.04,1.39,1.24),(8.99,.01,.94,.96),(9.85,.11,.37,.46),(10,.12,.03,.03)],
              [(-1,WHITE),(-.28,'E2FFFF'),(-.22,'77D1EA'),(.05,steel),(.73,blue),(1,'326DB1')])
    for s in SIDES:
        leaf('Hydrofoil',[(6.7,-.32,.22,s*1.01),(5.95,-1,.47,s*1.35),
                          (5.34,-1.69,.37,s*1.81),(4.09,-2.41,.01,s*2.3)],fin,fat=.56)
    for j in range(3):
        x=6.75+j*.29
        facial(surf,[(x,.39-j*.04),(x-.11,-.06),(x-.02,-.54+j*.067)],INK,.048)
    eye(8.33,1.06,.35,.492,'FFAD25')
    facial(surf,[(7.71,.95),(8.21,.82),(8.64,.58)],blue,.078,.12)
    for s in SIDES:
        pts=[(7.88,-.28,.01),(8.28,-.5,.149),(8.78,-.54,.201),(9.23,-.4,.125),(9.69,-.19,.01)]
        leaf('Grin',[(x,z,r,s*(surf(x,z)+.054)) for x,z,r in pts],'351B39',fat=.81)
        for j in range(5):
            x=8.28+.275*j
            z=-.35+.049*(j-1)
            d=surf(x,z)+.24
            leaf('Fang',[(x,z,.117),(x+.02,z-.073,.083),(x+.045,z-.205,.001)],WHITE,s*d,.58)
    for s in SIDES:
        for j in range(4):
            x=4.15+.58*j
            leaf('Tiger stripe',[(x,.72+.12*j,.034,s*surf(x,.72+.12*j)),
                 (x+.09,.53+.09*j,.092,s*surf(x+.09,.53+.09*j)),
                 (x+.22,.15+.04*j,.002,s*surf(x+.22,.15+.04*j))],blue,fat=.55)
        leaf('Pelvic',[(5.26,-.66,.11),(4.85,-1.07,.227),(4.33,-1.5,.005)],fin,s*.59)
    dots(surf,[(9.57,.19,.073)],INK)

def whale():
    cobalt='254B9F'; violet='443A82'
    fin=[(0,'3E8ED7'),(.62,cobalt),(1,'5DE4ED')]
    for s in SIDES:
        leaf('Fluke',[(2.33,1.25,.11,0),(1.59,1.68,.48,.08*s),(.91,1.76+.51*s,.42,.64*s),
                      (.03,1.8+1.11*s,.01,1.28*s)],fin,fat=.94)
    leaf('Dorsal',[(5.48,1.14,.08),(4.69,1.63,.43),(3.78,2.12,.005)],fin)
    surf=body([(1.02,1.84,.018,.02),(1.82,1.46,.40,.45),(2.72,.59,.72,.79),(4.05,0,1.39,1.36),
               (5.97,0,2.01,1.79),(7.85,.19,2.18,2.0),(9.15,.32,1.81,1.74),(9.88,.38,.98,.99),(10,.4,.02,.05)],
              [(-1,'FFF9E7'),(-.29,'B8EEFF'),(-.23,'52BBE5'),(.12,'3785D1'),(.63,cobalt),(1,violet)])
    for j in range(6):
        frac=j/6
        coords=[]
        for x,z,bottom in [(5.57,-.68,-1.91),(6.27,-.8,-1.96),(7.1,-.74,-1.94),(8,-.58,-1.89),
                           (8.84,-.37,-1.56),(9.29,-.19,-1.25),(9.65,.03,-.83),(9.84,.18,-.54)]:
            coords.append((x,z+frac*(bottom-z)))
        facial(surf,coords,'619AC4' if j else INK,.028 if j else .055,.017,'Pleat')
    for s in SIDES:
        leaf('Flipper',[(5.96,-.38,.12,s*1.72),(5.38,-1.19,.58,s*1.96),(4.37,-1.95,.52,s*2.28),
                        (3.19,-2.46,.32,s*2.57),(2.58,-2.41,.009,s*2.69)],fin,fat=.63)
        for j in range(6):
            oval('Flipper fleck',5.26-.323*j,s*(2.34+.089*j),-1.19-.212*j,.093-.007*j,.073,.048,'99E8FF',29,n=16)
        oval('Blowhole',7.91,s*.21,2.355,.24,.1,.045,INK)
    eye(6.76,1.9,.05,.429,MINT)
    dots(surf,[(2.71,.69,.124),(3.27,.97,.17),(3.69,.61,.105),(4.13,1.11,.18),(4.63,.86,.092),
               (5.09,1.43,.136),(5.72,1.52,.065),(8.77,1.47,.091),(9.17,1.21,.064)],'81DEF5')


def jiaolong():
    jade='0EB694'; deep='04607B'
    flame=[(0,'C44326'),(.46,ORANGE),(.78,GOLD),(1,LEMON)]
    def spine(t):
        return 1.02*sin(1.42*(t-1.04))+.13*t-.68+1.32*max(t-7.15,0)**2
    def radius(t):
        return (.145+.065*t)*min(1,(8.07-t)*2.4)
    def polar(t,h):
        a=atan2(1.45*cos(1.42*(t-1.04))+.13+2.64*max(t-7.15,0),1)
        return (t-h*sin(a),spine(t)+h*cos(a))
    sweep('Serpent',[(t,0,spine(t),radius(t),radius(t)*.95) for t in [1+j*.16 for j in range(45)]],
          [(-1,LEMON),(-.58,'FFE698'),(-.52,GOLD),(-.42,MINT),(.36,jade),(.83,deep),(1,SEA)],
          body='spine',n=48,steps=3)
    for j in range(5):
        t=j-2
        leaf('Tail plume',[(1.31,-.29,.07),(.8,-.85,.21),(.07+.19*t,-1.09-.34*t,.19),
                           (-.61+.25*t,-.84-.58*t,.003)],flame,-.05*j)
    for j in range(24):
        t=1.38+j*.273
        r=radius(t)
        x,z=polar(t,r*.9)
        leaf('Manelet',[(x+.07,z-.15,.066),(x-.06,z+.05,r*.39),(x-.39,z+r*.82,.008)],flame)
        a=atan2(1.45*cos(1.42*(t-1.04))+.13+2.64*max(t-7.15,0),1)
        for s in SIDES:
            for k in range(2):
                u=t+.112*k
                x,z=polar(u,r*(.39*k-.06))
                oval('Scale',x,s*r*(.91-.07*k),z,r*.45,r*.127,r*.234,
                     ('21C6A3' if k else '067D84') if j%4 else GOLD,a*180/pi,n=14)
            line([(*polar(t,r*h),s*r*d) for h,d in [(-.49,.85),(-.73,.68),(-.94,.34)]],'EBA44A',.018,name='Scute')
    for s in SIDES:
        for k in [3.36,6.38]:
            x,z=polar(k,-.17)
            d=radius(k)*s
            leaf('Arm',[(x,z,.19,d),(x-.43,z-.48,.147,d*1.4),(x-.16,z-.86,.107,d*1.61)],jade,fat=.87)
            for j in range(3):
                leaf('Talon',[(x-.19,z-.8,.082),(x-.04+j*.1,z-1+.1*j,.07),
                              (x+.06+j*.16,z-1.22+.13*j,.004)],GOLD,d*1.64,.81)
        for j in range(5):
            leaf('Ruff',[(8.46,1.27,.11,.36*s),(7.88,1.45-.19*j,.244,.62*s),
                         (7.39,1.83-.37*j,.19,.69*s),(6.91,1.79-.5*j,.003,.71*s)],flame)
        leaf('Antler',[(8.48,1.68,.16),(8.17,2.27,.133),(7.47,2.56,.093),(6.93,2.99,.005)],[(0,ORANGE),(.61,GOLD),(1,LEMON)],.37*s,.91,'Gilt')
        leaf('Tine',[(7.79,2.44,.094),(7.56,2.84,.075),(7.56,3.23,.004)],GOLD,s*.37,.82,'Gilt')
        leaf('Ear',[(8.29,1.73,.1),(7.83,2,.177),(7.28,2.07,.005)],MINT,s*.57)
    oval('Neck',8.01,0,1.004,.798,.62,.693,[(-1,LEMON),(-.31,MINT),(1,jade)],34)
    oval('Skull',8.52,0,1.37,.98,.74,.84,[(-1,MINT),(.6,jade),(1,deep)])
    oval('Chin',9.12,0,.979,.96,.51,.319,'FFF1AF',5)
    oval('Muzzle',9.34,0,1.31,.8,.573,.342,MINT,6)
    oval('Nose',9.88,0,1.52,.338,.527,.25,jade)
    eye(8.85,.689,1.59,.34)
    for s in SIDES:
        oval('Nostril',10.01,s*.44,1.596,.096,.061,.067,INK)
        leaf('Brow',[(9.23,1.76,.03),(8.87,1.925,.111),(8.53,2.12,.103),(8.19,2.11,.006)],[(0,GOLD),(1,LEMON)],s*.82,.73)
        line([(8.87,1.205,s*.72),(9.27,1.11,s*.53),(9.82,1.14,s*.44),(10.03,1.23,s*.25)],INK,.048)
        leaf('Beard',[(9.64,.85,.087),(9.38,.44,.119),(9.04,.28,.081),(8.83,-.02,.006)],flame,.25*s,.86)
        line([(9.91,1.39,.51*s),(10.38,1.04,.76*s),(10.21,.43,1.02*s),(9.55,.15,1.14*s),
              (8.42,.16,1.24*s),(7.69,-.47,1.11*s),(7.12,-.55,.93*s)],LEMON,.035,name='Whisker')

def kun():
    lapis='22338A'; purple='673CBB'; cyan='21E6EF'; frost='9DFFEF'
    tide=[(0,'192967'),(.4,'3541B8'),(.69,'3882F8'),(.91,cyan),(1,frost)]
    gilt=[(0,'CE6329'),(.51,GOLD),(1,LEMON)]
    for s in SIDES:
        for j in range(5):
            k=1-j*.145
            leaf('Tidal fan',[(3.29,0,.14),(1.99,.32*s,.51,-j*.06),(1.09,s*1.79*k,.37,-j*.086),
                              (.27-j*.099,s*2.33*k,.22,-j*.08),(-.28-j*.07,s*2.91*k,.01,-j*.057)],tide)
        line([(2.47,.16*s,-.1),(1.99,.32*s,-.18),(1.09,1.79*s,-.126),(.27,2.33*s,-.078),(-.28,2.91*s,0)],GOLD,.049,name='Filigree',finish='Gilt')
    for j in range(7):
        x=3.39+j*.726
        h=1.43+1.45*sin(j*.427)
        leaf('Cloud crest',[(x+.43,h-1.27,.05),(x,h-.38,.48),(x-.49,h+.11,.365),(x-1.23,h+.36,.014)],tide if j<5 else gilt)
    surf=body([(1.54,0,.01,.01),(1.94,0,.38,.31),(2.44,0,.563,.53),(3.91,.02,1.37,1.09),(5.94,.18,2.09,1.68),
               (7.69,.34,2.28,1.95),(9.17,.25,1.97,1.78),(10.11,.13,1.28,1.21),(10.44,.09,.53,.52),(10.48,.06,.013,.03)],
              [(-1,'FAF1FF'),(-.69,'98DEFF'),(-.52,'5DE1FF'),(-.44,'3481DA'),(-.19,'393FA5'),(.16,'212568'),(.64,lapis),(1,purple)])
    for s in SIDES:
        for j in range(6):
            leaf('Great wing',[(7.36,-.06,.127,1.87*s),(6.29,-.63,.37,(2.02+.09*j)*s),
                               (5.34-j*.18,-1.94+.23*j,.43,(2.38+.13*j)*s),
                               (4.1-j*.19,-2.71+.35*j,.28,(2.98+.13*j)*s),
                               (3.04-j*.21,-2.89+.47*j,.006,(3.61+.13*j)*s)],tide if j<5 else gilt,fat=.65)
        for j in range(4):
            line([(6.24,-.69,2.36*s),(5.34-j*.18,-1.94+.23*j,(2.65+.13*j)*s),
                  (4.1-j*.19,-2.71+.35*j,(3.18+.13*j)*s),(3.22-j*.21,-2.88+.47*j,(3.56+.13*j)*s)],
                  frost,.023,name='Rachis')
        for j in range(3):
            leaf('Wing covert',[(7.38,-.13,.121,1.99*s),(6.57,-.7+.18*j,.26,(2.65+j*.09)*s),
                               (5.64-j*.2,-1.52+.48*j,.008,(3+j*.14)*s)],gilt if not j else tide,fat=.59)
        for j in range(3):
            leaf('Temple',[(8.53,.55,.04,1.88*s),(7.92,.33+.26*j,.138,2.02*s),
                           (7.04-.33*j,.31+.43*j,.008,1.94*s)],gilt,fat=.69,finish='Gilt')
        leaf('Ventral',[(4.97,-.82,.11),(4.09,-1.45,.32),(2.74,-1.81,.005)],tide,.54*s)
    eye(8.66,1.84,.54,.43,cyan,GOLD)
    for j in range(3):
        facial(surf,[(7.58+.22*j,-.08),(7.75+.22*j,-.48),(8.28+.22*j,-.88)],GOLD,.036,.032,'Gills')
    facial(surf,[(8.54,-.27),(9.01,-.43),(9.59,-.38),(10.08,-.25),(10.39,-.09),(10.45,-.03)],INK,.071,.026)
    facial(surf,[(8.58,-.35),(9.01,-.51),(9.59,-.47),(10.08,-.34),(10.38,-.16)],GOLD,.045,.04)
    for j in range(2):
        coords=[(2.49+t*.21,.27*sin(.48*t)+.069*t+.24*j) for t in range(20)]
        facial(surf,coords,GOLD if j else cyan,.032,.035,'Current')
    for j in range(17):
        x=3.46+j*.349
        z=1.1+.29*sin(j*1.71)+.036*j
        dots(surf,[(x,z,.047+.031*(j%3))],LEMON if j%3==0 else frost)
    for x,z,r in [(4.2,.13,.17),(5.59,.24,.29),(6.77,1.22,.17),(8.54,1.76,.23),(9.65,.73,.14)]:
        for s in SIDES:
            d=(surf(x,z)+.029)*s
            for w,h in [(1,.27),(.36,.85)]:
                leaf('Star',[(x-r*w,z,.001),(x,z,r*h),(x+r*w,z,.001)],LEMON,d,.53,'Gilt')
    for s in SIDES:
        for j in range(2):
            line([(9.98,-.43,1.11*s),(9.65,-1.08,1.64*s),(8.67,-1.68-j*.26,2*s),
                  (7.33,-1.85-j*.42,2.39*s),(6.18,-2.31-j*.48,2.91*s),(5.49,-2.28-j*.54,3.17*s)],
                 GOLD if j else frost,.038,name='Barbel')


def peng():
    saffron='FF9820'; ruby='AE2540'; amber='E85819'
    sun=[(0,amber),(.38,saffron),(.72,'FFDA38'),(1,'FFF69F')]
    copper=[(0,'952146'),(.31,'DC3420'),(.6,ORANGE),(.93,GOLD),(1,LEMON)]
    dusk=[(0,'86234E'),(.68,'DD3327'),(1,'FF8A1B')]
    # Banked pose keeps both shoulders and the opposing flight feathers visible in profile.
    for j in range(9):
        k=j/8
        leaf('Train',[(5.42,0,.21,0),(3.38,-.09-.65*k,.38,.26-.1*j),
                      (1.31+.8*k,.26-1.69*k,.36,.54-.14*j),
                      (-.45+1.69*k,.91-2.94*k,.013,.69-.18*j)],copper if j%3 else sun,fat=.47)
    for j in range(10):
        k=j/9
        leaf('Far primary',[(6.18,.43,.154,.61),(6.99-.15*j,2.33-.54*k,.483,1.64),
                            (7.33-.24*j,4.18-1.63*k,.431,2.91),
                            (6.92-.22*j,5.82-2.51*k,.009,4.27)],copper if j<6 else dusk,fat=.54)
    for j in range(6):
        leaf('Far covert',[(6.26,.46,.159,.5),(6.97-.27*j,1.52,.47,1.23),
                           (7.58-.38*j,3.49-.31*j,.007,2.27)],sun,fat=.63)
    for s in SIDES:
        x=4.84+.42*s
        leaf('Hock',[(x,-.46,.42),(x-.29,-1.07,.36),(x-.67,-1.37,.21)],copper,s*.46,.91)
        leaf('Ankle',[(x-.42,-1.27,.17),(x-1,-1.51,.13),(x-1.15,-1.68,.08)],GOLD,s*.5,.87)
        for j in range(3):
            leaf('Claw',[(x-1.17,-1.58,.082),(x-.99+.16*j,-1.88+.07*j,.096),
                         (x-.73+.17*j,-2.07+.1*j,.06),(x-.69+.2*j,-2.23+.18*j,.005)],[(0,GOLD),(.55,amber),(.74,amber),(1,INK)],s*(.42+.12*j),.86)
    body([(2.91,-.19,.07,.06),(4.05,-.14,.67,.61),(5.85,-.06,1.19,1.09),(7.16,.15,1.32,1.14),
          (8.11,.59,1.11,.95),(8.82,.76,.61,.61),(9,.86,.01,.02)],
         [(-1,'FFF2C6'),(-.39,'FFDC58'),(-.07,GOLD),(.49,ORANGE),(1,ruby)])
    for j in range(11):
        k=j/10
        leaf('Primary',[(6.31,.67,.167,-.81),(4.68-.126*j,2.48-1.29*k,.492,-1.61-.058*j),
                        (2.78-.181*j,4.36-3.1*k,.429,-2.46-.06*j),
                        (1.39-.11*j,6.34-5.04*k,.012,-3.21-.11*j)],copper if j%4 else sun,fat=.55)
    for j in range(11):
        k=j/10
        leaf('Secondary',[(6.48,.61,.171,-1.01),(5.03-.125*j,2.01-1.21*k,.453,-1.82-.06*j),
                          (4.28-.19*j,3.11-2.31*k,.384,-2.41-.072*j),
                          (3.06-.155*j,4.64-4.01*k,.01,-2.88-.08*j)],sun if j<8 else copper,fat=.59)
    for j in range(9):
        k=j/8
        leaf('Greater covert',[(6.68,.57,.16,-.98),(5.75-.14*j,1.57-1.24*k,.43,-2.12-.075*j),
                               (5.31-.21*j,2.48-2.2*k,.34,-2.46-.08*j),
                               (4.52-.205*j,3.59-3.42*k,.009,-2.93-.08*j)],copper,fat=.62)
        if j>0:
            x,z,d=5.31-.21*j,2.48-2.2*k,-2.46-.08*j
            oval('Sun spot',x,d-.204,z,.119,.049,.058,LEMON,48-5*j,'Gilt',n=18)
    for j in range(8):
        k=j/7
        leaf('Lesser covert',[(6.86,.47,.147,-.92),(6.02-.18*j,1.51-1.51*k,.328,-1.67-.053*j),
                              (5.56-.249*j,2.56-2.92*k,.011,-2.51-.09*j)],sun,fat=.71)
    for j in range(5):
        leaf('Shoulder',[(7.12,.55,.138,-.8),(6.48-.13*j,.97-.28*j,.312,-1.53),
                         (6.05-.22*j,1.65-.54*j,.007,-1.99-.06*j)],copper,fat=.69)
    for j in range(7):
        x,z,d=6.02-.18*j,1.51-1.51*j/7,-1.67-.053*j
        leaf('Shoulder barb',[(x+.05,z-.05,.021,d-.22),(x-.18,z+.127,.061,d-.48),
                              (x-.4,z+.32-.06*j,.004,d-.61)],LEMON,fat=.63,finish='Gilt')
    oval('Crown',8.25,0,1.01,1.19,.967,1.014,[(-1,'F59420'),(.13,'FFDC42'),(.71,'FFF398'),(1,'FFFBDD')],12,n=48)
    for j in range(5):
        leaf('Crest',[(8.56,1.68,.107),(7.79,2.04-.23*j,.232),
                      (7.03-.16*j,2.09-.29*j,.209),(6.37-.13*j,2.48-.39*j,.008)],sun if j else copper,-.12*j,.85)
    for s in SIDES:
        for j in range(6):
            leaf('Hackle',[(8.44,.74,.138,s*.75),(7.93,.81-.16*j,.289,s*1.01),
                           (7.24-.07*j,.87-.22*j,.23,s*1.21),(6.61+.16*j,1.14-.44*j,.015,s*1.49)],
                 [(0,GOLD),(.63,'FFEC80'),(1,'FFFBD0')],fat=.69)
        for j in range(3):
            leaf('Mask',[(8.69,1.12,.075),(8.14,1.13-.15*j,.16),(7.31-.19*j,1.68-.37*j,.003)],dusk,s*.97,.73)
    eye(8.67,1.109,1.19,.389,ORANGE)
    for s in SIDES:
        leaf('Brow',[(9.12,1.33,.047),(8.7,1.51,.163),(8.16,1.78,.131),(7.41,1.84,.007)],[(0,ORANGE),(.44,LEMON),(1,WHITE)],1.335*s,.82)
    oval('Mandible',9.35,0,.643,.71,.51,.231,amber,-3)
    leaf('Beak',[(8.94,1.03,.211),(9.61,1.032,.403),(10.17,.85,.292),(10.31,.349,.004)],
         [(0,ORANGE),(.42,GOLD),(.66,saffron),(1,'983342')],fat=1.29)
    for s in SIDES:
        oval('Cere',9.55,s*.5,1.14,.111,.052,.058,'8E3431',-19)
        line([(9.09,.78,s*.56),(9.47,.694,s*.482),(9.93,.65,s*.349),(10.09,.56,s*.174)],'73292D',.046)


def group_details(slug):
    # Join repeated markings by type. Linked selections remain editable islands.
    groups={'frog':['Web','Toe','Freckle'],'grouper':['Dapple'],'jiaolong':['Scale','Scute']}
    for prefix in groups.get(slug,[]):
        pieces=[o for o in root.children if o.name.split('.')[0]==prefix]
        with bpy.context.temp_override(active_object=pieces[0],selected_editable_objects=pieces):
            bpy.ops.object.join()
    bpy.context.view_layer.update()

def finish(records):
    # Layout in world units. A single orthographic exposure covers all nine.
    positions=[(1.86,4.18),(4.41,4.18),(7.30,4.18),(10.8,4.18),(15.28,4.18),
               (4.43,8.73),(12.98,8.73),(9.11,15.48),(26.90,10.47)]
    for data,collection,(x,z) in zip(records,scene.collection.children,positions):
        collection.hide_render=False
        obj=next(o for o in collection.objects if o.type=='EMPTY')
        obj.location+=Vector((x-18,0,10.3-z))
        obj.empty_display_size=.18
        data['center']=(x,z)
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        (folder/'index.json').write_text(json.dumps(records,ensure_ascii=False))
        render(folder/'plate.png',(0,0,0),36,3600,2060)
        subprocess.run([os.environ.get('FISH_PYTHON','/usr/bin/python3'),str(Path(__file__).with_name('sheets.py')),
                        str(folder),str(OUT)],check=True)
    scene.render.filepath='//../renders/plate.png'
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                sp=area.spaces.active
                sp.overlay.show_overlays=False
                sp.shading.type='SOLID'
                sp.shading.color_type='VERTEX'
                sp.shading.light='STUDIO'
                sp.region_3d.view_perspective='CAMERA'
                sp.region_3d.view_camera_zoom=14
    bpy.context.preferences.filepaths.save_version=0
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND),compress=True)

def setup():
    global cam
    cam=bpy.data.objects.new('Orthographic',bpy.data.cameras.new('Orthographic'))
    scene.collection.objects.link(cam)
    cam.data.type='ORTHO'
    cam.data.clip_end=500
    scene.camera=cam
    for name,loc,power,tint,angle in [
        ('Apricot', (4,-6,9),3.25,(1,.87,.74),.48),
        ('Sky',(-3,-4,2),1.04,(.52,.83,1),.65),
        ('Rim',(-4,5,5),3.65,(.66,.92,1),.34)]:
        data=bpy.data.lights.new(name,'SUN')
        data.energy=power
        data.color=tint
        data.angle=angle
        lamp=bpy.data.objects.new(name,data)
        scene.collection.objects.link(lamp)
        lamp.location=loc
        lamp.rotation_euler=Vector(loc).to_track_quat('Z','Y').to_euler()

def render(path,center,span,width,height=None,angle=(0,-1,0)):
    cam.rotation_euler=Vector(angle).to_track_quat('Z','Y').to_euler()
    cam.location=Vector(center)+Vector(angle).normalized()*68
    cam.data.ortho_scale=span
    scene.render.resolution_x=width
    scene.render.resolution_y=height or width
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)

def build():
    global col,root,current
    setup()
    records=[]
    for i,slug in enumerate(IDS):
        name=f'{i+1:02d} {NAMES[i]} · {slug}'
        col=bpy.data.collections.new(name)
        scene.collection.children.link(col)
        root=bpy.data.objects.new(name,None)
        col.objects.link(root)
        current=slug
        globals()[slug]()
        group_details(slug)
        bpy.context.view_layer.update()
        parts=list(root.children)
        bounds=[o.matrix_world@v.co for o in parts for v in o.data.vertices]
        left,right=min(p.x for p in bounds),max(p.x for p in bounds)
        low,high=min(p.z for p in bounds),max(p.z for p in bounds)
        length=2**(i/2)
        scale=length/(right-left)
        root.scale=(scale,)*3
        root.location=(-scale*(left+right)/2,0,-scale*(low+high)/2)
        span=max(length,(high-low)*scale)
        filename=f'stage-{i+1:02d}-{slug}.png'
        info=dict(stage=i+1,path=filename,parts=len(parts),faces=sum(len(o.data.polygons) for o in parts),
                  forms={k:sum(o['form']==k for o in parts) for k in sorted(set(o['form'] for o in parts))},
                  length=length,height=(high-low)*scale)
        print(info,flush=True)
        records.append(info)
        render(OUT/filename,(0,0,0),span*1.11,1024)
        if slug=='kun':
            render(OUT/'hero-3q.png',(0,0,0),span*1.10,1800, 1300,(.84,-1,.49))
        col.hide_render=True
    finish(records)

build()
