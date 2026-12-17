"""Nine hand-shaped swimmers. Run with Blender 4.5 in background mode."""
import bpy
import os
import subprocess
import json
import tempfile
from pathlib import Path
from math import pi, sin, cos, sqrt, atan2, radians
from mathutils import Matrix, Vector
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
        def dorsal(x,y):
            for p,q in zip(rr,rr[1:]):
                if p[0]<=x<=q[0]:
                    _,_,zc,h,d=mix(p,q,(x-p[0])/(q[0]-p[0]))
                    return zc+h*sqrt(max(0,1-(y/d)**2))
            raise ValueError(x)
        surface.dorsal=dorsal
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

def plume(name,rows,c,side=1,finish='Silk',rim=None):
    """Sweep in plan view. Rows give x, lateral distance, height, half-width and thickness."""
    n=48 if name=='Primary' else 24
    v=[]; colors=[]
    rr=[sample(rows,i/9) for i in range(9*(len(rows)-1)+1)]
    for i,(x,y,z,w,h) in enumerate(rr):
        a,b=rr[max(0,i-1)],rr[min(len(rr)-1,i+1)]
        theta=atan2(side*(b[1]-a[1]),b[0]-a[0])
        base=ramp(c,i/(len(rr)-1))
        for j in range(n):
            angle=2*pi*j/n
            offset=max(.001,w)*cos(angle)
            v.append((x-offset*sin(theta),side*y+offset*cos(theta),z+max(.001,h)*sin(angle)))
            pigment=mix(base,rgb(rim),abs(cos(angle))**6*.82) if rim else base
            if name=='Primary':
                # Fine gold rachis on both faces, widening into a sunlit tip.
                t=i/(len(rr)-1)
                edge=min(1,max(0,(t-.855)*9))
                rachis=abs(sin(angle))**156*max(0,min(1,8*(t-.48)))
                pigment=mix(pigment,rgb('FFDB55'),.67*max(rachis,edge))
            colors.append(pigment)
    mesh(name,'平展扫掠',v,colors,n,finish)

def inlay(surf,name,xy,c,s,r=.04):
    # Project the centre of a tapered stripe onto the actual curved back.
    rows=[]
    for i in range(4*(len(xy)-1)+1):
        x,y=sample(xy,i/4)
        w=r*max(.08,min(1,i/4,(4*(len(xy)-1)-i)/4))
        rows.append((x,y,surf.dorsal(x,y)+.008,w,w))
    plume(name,rows,c,s,'Pearl')

def eye(x,d,z,r,iris=GOLD,outer=INK,tilt=44):
    # Rotate the entire stack around the socket so the iris and catchlights
    # read from both orthographic cameras.
    a=radians(tilt)
    for s in SIDES:
        def disc(name,dx,dz,depth,w,t,h,c,finish='Silk'):
            o=oval(name,x+dx*r,s*(d+(depth*cos(a)-dz*sin(a))*r),z+(depth*sin(a)+dz*cos(a))*r,
                   w*r,t*r,h*r,c,finish=finish,n=40 if w>.2 else 20)
            o.rotation_euler.x=s*a
        disc('Socket',0,0,0,1.09,.56,1.11,outer)
        disc('Iris',.022,.01,.172,.976,.488,.985,[(-1,LEMON),(0,iris),(1,iris)],'Pearl')
        disc('Pupil',.10,.013,.35,.772,.39,.81,[(-1,'234575'),(-.4,DARK),(1,'06112B')],'Lacquer')
        disc('Catchlight',.32,.26,.722,.215,.104,.224,WHITE,'Spark')
        disc('Glint',-.23,-.31,.694,.109,.064,.11,ICE,'Spark')

def dots(surf,pts,c):
    for x,z,r in pts:
        d=surf(x,z)
        for s in SIDES:
            oval('Dapple',x,s*d,z,r,.54*r,r*.89,c,n=16)

def tadpole():
    plume('Veil',[(4.75,0,0,.26,.22),(3.14,.21,.25,.85,.65),(1.64,.61,.32,.98,.76),
                  (-.39,-.31,-.35,.62,.52),(-2.12,-.29,-.34,.008,.01)],
          [(0,'26488F'),(.42,'208BD6'),(.8,'26D8EF'),(1,ICE)],rim=MINT)
    plume('Tail',[(4.33,0,.29,.56,.64),(2.8,.32,.85,.32,.23),(1.54,.54,1.01,.22,.16),
                  (-.42,-.32,.14,.13,.08),(-2.12,-.29,-.34,.003,.003)],[(0,INK),(.55,'174798'),(1,MINT)])
    oval('Polliwog',6.57,0,.03,3.43,2.34,2.64,[(-1,'54D7EA'),(-.42,'244583'),(.3,'17294F'),(.76,'174786'),(1,'2C8BD2')],n=64)
    def skin(x,z):
        return 2.34*sqrt(max(0,1-((x-6.57)/3.43)**2-((z-.03)/2.64)**2))
    eye(7.72,1.74,1.37,1.14,'57EDFF',tilt=46)
    for s in SIDES:
        for x,y,r in [(4.42,.88,.19),(5.1,1.2,.128),(5.29,.68,.093)]:
            z=.03+2.64*sqrt(1-((x-6.57)/3.43)**2-(y/2.34)**2)
            oval('Pearl',x,s*y,z,r,r,.10,MINT,n=20)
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
        oval('Turret',7.58,s*1.18,1.92,1.28,1.09,1.36,lime)
        oval('Haunch',4.15,s*1.52,-.27,1.86,1.06,.98,jade,-25)
        plume('Shin',[(5.37,1.61,-.94,.33,.38),(4.37,2.27,-1.42,.52,.51),
                      (2.48,1.77,-1.19,.31,.33),(1.93,1.68,-1.24,.22,.22)],lime,s)
        plume('Foreleg',[(7.04,1.36,.07,.39,.37),(6.36,2.39,-.82,.44,.47),
                         (7.29,3.21,-1.79,.25,.26)],jade,s)
        for j in range(3):
            for x,y,z,dx,dy,w in [(2.06,1.68,-1.24,(-1.49,-1.89,-1.53)[j],.39+.86*(j-1),.225),
                                  (7.23,3.15,-1.73,(1.21,1.11,.59)[j],.63+.58*(j-1),.18)]:
                end=(x+dx,y+dy,z+.29-.41*j)
                plume('Web',[(x,y,z,.23,.24),(x+.54*dx,y+.41*dy,z-.13*j,.16,.16),(*end,.09,.11)],lime,s)
                oval('Toe',end[0],s*end[1],end[2],w,w,w*.86,'FFCD44',n=20)
        line([(7.12,.055,s*1.73),(7.71,-.16,s*1.82),(8.6,-.10,s*1.64),(9.49,.08,s*.97),(9.91,.41,0)],'472138',.065)
        oval('Nostril',9.47,s*1.18,1.22,.11,.091,.084,moss)
        oval('Cheek',6.54,s*1.81,.5,.47,.17,.24,'FF9766')
        for x,z in [(3.47,.05),(4.09,.13),(3.95,-.36)]:
            oval('Freckle',x,s*2.52,z,.18,.12,.17,moss,n=16)
            # Paired moss markings
        for x,y,z,r in [(4.2,.5,1.27,.24),(4.85,.89,1.36,.18),(5.29,.43,1.66,.13)]:
            oval('Freckle',x,s*y,z,r,r,.11,moss,n=20)
    eye(7.92,1.782,2.54,1.01,LEMON,tilt=46)

def goldfish():
    verm='F33C17'
    fire=[(0,'C1242B'),(.47,ORANGE),(.79,GOLD),(1,'FFF3BD')]
    for s in SIDES:
        for j in range(4):
            t=j/3
            plume('Fan',[(3.98,0,0,.28,.39),(2.86,.54-.29*t,s*.53,.58,.54),
                         (1.71-.24*t,1.77-1.44*t,s*(1.83-1.51*t),.59,.61),
                         (.72+.23*t,2.21-1.85*t,s*(2.02-1.71*t),.41,.39),
                         (-.19-.12*sin(t*pi)+.76*t*t,2.81-2.56*t,s*(2.45-2.23*t),.005,.007)],
                  fire,s,rim='FFB83C')
    leaf('Crown',[(7.87,1.19,.1),(6.65,2.17,.65),(5.55,2.49,.69),(4.23,2.62,.01)],fire)
    surf=body([(1.35,0,.012,.012),(2.33,0,.52,.43),(3.39,0,.55,.55),(4.52,0,1.23,1.07),(6.26,.07,2.06,1.7),(7.54,.16,2.09,1.83),(8.87,.14,1.69,1.46),(9.73,0,.92,.84),(9.94,.02,.01,.01)],
              [(-1,'FFF1A0'),(-.53,'FFE495'),(-.41,GOLD),(.01,'FF7912'),(.56,verm),(1,'FF5615')])
    for s in SIDES:
        leaf('Ventral',[(6.65,-1.08,.12),(5.65,-1.89,.54),(4.91,-2.46,.32),(4.19,-2.53,.01)],fire,.55*s)
        plume('Paddle',[(6.86,1.42,-.07,.16,.12),(6.29,2.05,-.58,.51,.54),
                        (5.58,2.61,-.89,.46,.48),(4.54,2.92,-.72,.006,.006)],fire,s,rim=GOLD)
        oval('Pout',9.73,s*.22,-.26,.31,.57,.2,'FB582B')
        oval('Sun scale',6.96,s*.94,1.89,.43,.28,.154,'FFF3C5',15)
        oval('Sun scale',6.39,s*.83,1.87,.224,.18,.12,LEMON)
    eye(8.44,1.41,1.02,.93)
    dots(surf,[(5.26,.62,.19),(5.94,.98,.17),(6.56,1.29,.13),(6.15,.51,.13)],LEMON)
    facial(surf,[(7.32,.08),(7.38,-.55),(7.76,-1.04),(8.29,-1.32)],'D74A1C',.048)
    facial(surf,[(9.03,-.37),(9.31,-.53),(9.62,-.53),(9.79,-.41)],'752642',.056,.095)


def grouper():
    aub='88334E'; coral='FF7650'; peach='FFC178'
    fin=[(0,aub),(.63,'F9563B'),(1,peach)]
    for j in range(7):
        t=(j-3)/3
        plume('Paddle tail',[(2.54,0,0,.29,.29),(1.24,t*.63,t*.63,.39,.4),
                             (.42+.24*t*t,t*1.32,t*1.32,.38,.39),(.03+.41*t*t,t*1.56,t*1.56,.012,.012)],fin)
    for j in range(9):
        x=3.12+j*.52
        z=1.02+sin(j*.33)*1.12
        leaf('Spiny dorsal',[(x+.43,z-.72,.13),(x,z-.02,.44),(x-.42,z+.53+.07*j,.015)],fin)
    leaf('Anal fin',[(5,-.63,.11),(3.98,-1.47,.51),(2.58,-1.77,.02)],fin)
    surf=body([(1.44,0,.05,.04),(2.04,0,.59,.54),(2.96,0,1.04,.84),(4.41,.06,1.72,1.3),(6.53,.17,2.07,1.72),(7.89,.09,1.83,1.58),(9.32,-.22,1.25,1.16),(9.72,-.39,.38,.44),(9.74,-.4,.02,.02)],
              [(-1,'FFF0AD'),(-.5,peach),(-.15,coral),(.48,'DA5050'),(1,'FF8251')])
    dots(surf,[(2.61,.2,.17),(3.08,-.37,.21),(3.45,.54,.23),(3.93,-.08,.28),(4.39,.84,.25),
               (4.95,.26,.19),(5.38,1.28,.32),(5.96,.65,.18),(6.28,1.61,.15),(6.81,1.03,.3),
               (6.97,.09,.17),(7.52,1.45,.17),(8.19,1.47,.116),(4.06,-.82,.15),(9.01,.29,.14)],'642A45')
    dots(surf,[(3.5,.04,.094),(4.7,.55,.1),(5.29,.78,.098),(6.42,.4,.12),(6.81,1.53,.09),(7.1,.49,.102)],'FFE398')
    for s in SIDES:
        for j in range(4):
            plume('Scalloped fin',[(6.5,1.54,-.11,.15,.125),(5.74,1.91+.11*j,-.25-.23*j,.38,.35),
                                  (4.74+j*.16,2.03+.29*j,-.25-.34*j,.32,.31),
                                  (4.28+j*.22,2.02+.34*j,-.23-.38*j,.008,.009)],fin,s)
        leaf('Pelvic',[(7.18,-1.21,.1),(6.49,-2,.41),(5.46,-2.33,.02)],fin,s*.73)
        for x,y,r in [(3.92,.56,.118),(5.85,.57,.21),(7.29,.48,.164),
                      (8.45,.41,.127),(8.89,.74,.18)]:
            oval('Dapple',x,s*y,surf.dorsal(x,y),r,r,.087,'752544',n=20)
    eye(8.05,1.29,1.02,.72)
    facial(surf,[(7.07,.28),(6.88,-.45),(7.2,-1.08),(7.83,-1.41)],aub,.08)
    for s in SIDES:
        for name,off,rad,color in [('Jaw',-.28,.26,'FFAA65'),('Upper lip',.16,.21,coral),('Gape',-.025,.103,'482138')]:
            leaf(name,[(7.62,-.56,.025,s*1.55),(8.34,-.85+off*.73,rad,s*1.32),
                        (9.16,-.68+off,rad*1.15,s*1.18),(9.68,-.37+off,rad*1.22,s*.78),
                        (9.88,-.32+off,rad,0),(10.056,-.32+off,.015,0)],color,fat=3.9 if name=='Gape' else 1.48)

def shark():
    # White shark. The first dorsal and the vertical flukes bank slightly
    # into the turn so their chords stay legible from directly overhead.
    fin=[(0,'577B96'),(.44,'305576'),(.79,'203A59'),(.95,'132C47'),(1,'A0DAE8')]
    surf=body([(1.14,.06,.07,.034),(1.57,.056,.239,.21),(2.12,0,.21,.235),
               (3.47,0,.48,.47),(5.18,0,.89,.842),(6.52,.012,1.09,.99),
               (7.39,.014,1.025,.956),(8.38,.056,.785,.817),(9.12,.1,.48,.595),
               (9.79,.155,.168,.229),(10,.178,.016,.017)],
              [(-1,'E2F1F9'),(-.26,'F1FDFF'),(-.06,'FCFFFF'),(.29,'D4F5FF'),
               (.4,'86AEC5'),(.58,'527697'),(.77,'274660'),(1,'456D89')])
    def blade(name,rows,waist=0):
        # Horizontal sections (height, port offset, leading edge, trailing edge, thickness).
        v=[]; colors=[]
        for i in range(10*(len(rows)-1)+1):
            z,y,front,back,w=sample(rows,i/10)
            span=waist if i<waist*10 else len(rows)-1-waist
            c=ramp(fin,abs(i/10-waist)/span)
            for j in range(48):
                a=2*pi*j/48*(1 if rows[-1][0]>rows[0][0] else -1)
                v.append(((front+back+(front-back)*cos(a))/2,y+w*sin(a),z))
                colors.append(mix(c,rgb('9ED6E7'),.68*abs(cos(a))**12))
        mesh(name,'鳍面放样',v,colors,48,'Silk')
    blade('First dorsal',[(.69,0,6.48,4.42,.078),(.96,.045,6.36,4.72,.166),
                          (1.35,.235,6.09,4.99,.155),(1.91,.558,5.58,4.92,.087),
                          (2.31,.86,5.01,4.67,.047),(2.53,1.17,4.39,4.38,.003)])
    blade('Caudal',[(-1.72,-.87,.397,.384,.003),(-1.08,-.54,1.058,.731,.085),
                    (-.42,-.205,1.45,.88,.132),(0,0,1.82,.86,.161),
                    (.46,.24,1.49,.874,.13),(1.23,.58,.932,.586,.083),
                    (1.85,.838,.367,.192,.053),(2.13,.935,.014,.004,.003)],waist=3)
    leaf('Second dorsal',[(3.11,.31,.14),(2.92,.49,.174),(2.54,.748,.004)],fin)
    leaf('Anal fin',[(2.92,-.25,.12),(2.75,-.415,.165),(2.37,-.63,.004)],fin)
    for s in SIDES:
        plume('Hydrofoil',[(7.02,.57,-.31,.524,.205),(6.71,1.04,-.387,.698,.206),
                           (6.33,1.68,-.482,.467,.144),(5.91,2.207,-.56,.25,.093),
                           (5.29,2.72,-.57,.008,.005)],fin,s,rim='BDE6F5')
        plume('Pelvic',[(4.19,.36,-.39,.199,.116),(3.84,.63,-.495,.241,.103),
                        (3.29,.889,-.587,.004,.005)],fin,s,rim='93BFD9')
        for j in range(5):
            x=7.2+j*.19
            rows=[]
            for k in range(17):
                t=k/16
                u=x-.143*sin(pi*t)+.087*t
                z=(.87-.047*j)*cos(2.22*t)
                r=.003+.041*sin(pi*t)**.69
                rows.append((u,surf(u,z)-.006,z,r,r*.64))
            plume('Gill',rows,'0C1A30',s)
        inlay(surf,'Naris',[(9.29,.442),(9.415,.352),(9.49,.266)],DARK,s,.033)
        # Recessed mouth follows the white underside of the snout.
        mouth,chin=[],[]
        for j in range(13):
            t=j/12
            x=8.04+1.29*t
            z=-.265-.165*sin(pi*t)+.101*t
            r=.104*sin(pi*t)**.64+.004
            mouth.append((x,surf(x,z)+.004,z,r*.66,r*.87))
            chin.append((x,surf(x,z-r)+.004,z-r,r*.74,r*.69))
        plume('Grin',mouth,'2D1829',s)
        plume('Jaw',chin,'F4FDFF',s)
        for j in range(7):
            x,y,z,r,h=mouth[j+3]
            leaf('Tooth',[(x,z+h*.92,.055,s*(y+r*.63)),(x-.016,z+.021,.04,s*(y+r*.69)),
                          (x-.054,z-h*.53,.002,s*(y+r*.56))],WHITE,fat=.59)
    eye(8.754,surf(8.754,.388)-.034,.388,.201,'E49F45',DARK,37)

def whale():
    cobalt='254B9F'; violet='3850B5'
    fin=[(0,'3E8ED7'),(.62,cobalt),(1,'5DE4ED')]
    for s in SIDES:
        plume('Fluke',[(2.33,0,1.25,.13,.15),(1.49,.31,1.68,.56,.48),
                       (.92,1.28,1.76+.51*s,.51,.42),(.02,2.22,1.8+1.11*s,.01,.01)],fin,s,rim='7AECFF')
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
        flipper=[(6.08,1.48,-.38,.29,.19),(5.63,2.21,-1.19,.54,.58),
                         (4.64,2.93,-1.95,.49,.52),(3.56,3.37,-2.46,.35,.32),
                         (3.03,3.45,-2.41,.01,.009)]
        plume('Flipper',flipper,fin,s,rim='8BE6FF')
        for j in range(6):
            x,y,z,_,h=sample(flipper,1.24+.31*j)
            oval('Flipper fleck',x,s*y,z+h-.012,.091-.006*j,.09,.076,'99E8FF',29,n=16)
        oval('Blowhole',7.91,s*.21,2.355,.24,.1,.045,INK)
        for x,y,r in [(5.79,.93,.091),(6.34,1.19,.136),(8.7,1.03,.087),
                      (8.98,.81,.13),(9.21,.53,.076)]:
            oval('Frost',x,s*y,surf.dorsal(x,y),r,r,.074,'92EFF9',n=20)
    eye(6.94,1.76,1.03,.521,MINT)
    dots(surf,[(2.71,.69,.124),(3.27,.97,.17),(3.69,.61,.105),(4.13,1.11,.18),(4.63,.86,.092),
               (5.09,1.43,.136),(5.72,1.52,.065),(8.77,1.47,.091),(9.17,1.21,.064)],'81DEF5')


def jiaolong(phase=0):
    phase-=1.18  # Rest with an open S and room for the longest tail sweep.
    jade='0EB694'; deep='04607B'
    flame=[(0,'C44326'),(.46,ORANGE),(.78,GOLD),(1,LEMON)]
    # Increasing phase moves each bend towards smaller t (the tail).
    # Shorten the projection where the lateral slope is steepest.
    def spine(t):
        wave=(t-3.62)*1.24+phase
        strength=.5+.5*cos(pi*min(1,max(0,(t-5.42)/2.52)))
        return Vector((t-.121*sin(2*wave)*strength,1.23*sin(wave)*strength,
                       .81*sin(1.42*(t-1.04))+.13*t-.68+1.32*max(t-7.15,0)**2))
    def radius(t):
        return (.137+.065*t)*min(1,(8.26-t)*2.3)
    def frame(t):
        tangent=(spine(t+.001)-spine(t-.001)).normalized()
        normal=Vector((-tangent.y,tangent.x,0)).normalized()
        return normal,tangent.cross(normal)
    def point(t,lift,side=0):
        n,b=frame(t)
        return spine(t)+radius(t)*(side*n+lift*b)
    colors=[]; verts=[]
    bands=[(-1,LEMON),(-.58,'FFE698'),(-.52,GOLD),(-.42,MINT),(.32,jade),(.66,'18D6B0'),(1,deep)]
    for i in range(177):
        t=.91+i*7.29/176
        for j in range(48):
            angle=j*pi/24
            verts.append(point(t,sin(angle),cos(angle)))
            colors.append(ramp(bands,sin(angle)))
    mesh('Serpent','躯干放样',verts,colors,48,'Silk')
    # Continue the tail tangent into flexible rays. Reduce curvature as the
    # fan opens so the outside and inside rays stay in the same order.
    base=spine(1.06)
    def ray(u,j,width):
        theta=.99*cos(phase-3.17-1.29*u)
        mid=.99*cos(phase-3.17-.645*u)
        spread=.551*j*u**1.53
        x=base.x-2.34*u*cos(mid)-spread*sin(theta)
        y=base.y-2.34*u*sin(mid)+spread*cos(theta)
        return (x,y,base.z-.69*sin(2.49*u)-.57*j*u,width,width*.93)
    for j in range(-2,3):
        plume('Tail plume',[ray(u,j,w) for u,w in
              [(0,.147),(.26,.227),(.54,.247),(.79,.173),(1,.004)]],flame)
    for j in range(28):
        t=1.31+j*.232
        r=radius(t)
        plume('Manelet',[(*point(t,.78),r*.26,r*.25),(*point(t-.12,1.12),r*.29,r*.43),
                         (*point(t-.44,1.52),.005,.006)],flame)
        for s in SIDES:
            for k in range(2):
                pos=point(t+k*.088,.22+.49*k,s*(.95-.25*k))
                oval('Scale',*pos,r*.28,r*.197,r*.173,
                     ('8DFFDC' if k else '067D84') if j%4 else GOLD,n=16)
            plume('Scute',[(*point(t,h,s*d),.019,.02) for h,d in [(-.49,.85),(-.73,.68),(-.94,.34)]],'EBA44A')
    for s in SIDES:
        for k in [2.37,5.09]:
            x,y,z=spine(k)
            limb_start=set(col.objects)
            plume('Arm',[(x,y+s*.21,z,.21,.19),(x-.32,y+s*.77,z-.42,.16,.147),
                         (x+.033,y+s*1.07,z-.86,.132,.12)],jade)
            for j in range(3):
                plume('Talon',[(x,y+s*1.06,z-.81,.085,.082),(x+.13+j*.063,y+s*(1.28-.149*j),z-1+.1*j,.075,.07),
                               (x+.31+j*.09,y+s*(1.43-.23*j),z-1.22+.13*j,.004,.004)],GOLD)
            stroke=.71*cos(phase+(k-3.62)*1.24)+s*.21*sin(phase+k)
            shoulder=Vector((x,y,z))
            rotation=Matrix.Rotation(stroke,3,'Z')
            for limb in set(col.objects)-limb_start:
                limb.location=shoulder-rotation@shoulder
                limb.rotation_euler=rotation.to_euler()
    body_parts=set(col.objects)
    for s in SIDES:
        for j in range(5):
            plume('Ruff',[(8.56,.43,1.27,.128,.11),(7.97,.75+.071*j,1.55-.19*j,.27,.248),
                          (7.48,.54+.198*j,1.98-.37*j,.227,.21),
                          (6.92+.15*j,.48+.31*j,1.96-.49*j,.003,.003)],flame,s)
        plume('Antler',[(8.48,.29,1.93,.164,.16),(8.18,.51,2.31,.13,.133),
                        (7.47,.83,2.56,.102,.093),(6.79,.89,2.99,.005,.005)],flame,s,'Gilt')
        plume('Tine',[(7.92,.61,2.44,.089,.094),(7.64,1.11,2.84,.075,.075),
                      (7.41,1.31,3.23,.004,.004)],LEMON,s,'Gilt')
        plume('Ear',[(8.37,.59,1.73,.114,.1),(7.98,.91,2,.182,.177),(7.46,1.47,2.07,.005,.005)],MINT,s)
    oval('Neck',8.01,0,1.004,.798,.62,.693,[(-1,LEMON),(-.31,MINT),(1,jade)],34)
    oval('Skull',8.52,0,1.37,.98,.74,.84,[(-1,MINT),(.6,jade),(1,deep)])
    oval('Chin',9.12,0,.979,.96,.51,.319,'FFF1AF',5)
    oval('Muzzle',9.34,0,1.31,.8,.573,.342,MINT,6)
    oval('Nose',9.88,0,1.52,.338,.527,.25,jade)
    eye(8.96,.667,1.82,.359)
    for s in SIDES:
        oval('Nostril',10.01,s*.39,1.686,.096,.061,.067,INK)
        plume('Brow',[(9.26,.37,1.95,.03,.03),(8.86,.49,2.123,.112,.105),
                      (8.54,.77,2.14,.098,.109),(8.19,1.04,2.11,.006,.006)],[(0,GOLD),(1,LEMON)],s)
        line([(8.87,1.205,s*.72),(9.27,1.11,s*.53),(9.82,1.14,s*.44),(10.03,1.23,s*.25)],INK,.048)
        leaf('Beard',[(9.64,.85,.087),(9.38,.44,.119),(9.04,.28,.081),(8.83,-.02,.006)],flame,.25*s,.86)
        plume('Whisker',[(9.91,.48,1.39,.053,.049),(10.38,.93,1.04,.052,.051),
                         (10.02,1.51,.43,.045,.042),(9.14,1.79+s*.136*sin(phase-.6),.15,.038,.037),
                         (8.34,2.14+s*.29*sin(phase-1.2),.16,.026,.025),
                         (8.09+.17*cos(phase-1.7),2.42+s*.46*sin(phase-1.7),.28,.007,.007)],LEMON,s)
    # The antlers move rigidly with the skull, the long whiskers lag behind.
    pivot=Vector((8.05,0,1))
    turn=Matrix.Rotation(.087*sin(phase),3,'Z')
    for obj in set(col.objects)-body_parts:
        obj.location=pivot+turn@(obj.location-pivot)+Vector((0,.144*sin(phase),0))
        obj.rotation_euler=(turn@obj.rotation_euler.to_matrix()).to_euler()

def kun():
    lapis='22338A'; purple='673CBB'; cyan='21E6EF'; frost='9DFFEF'
    tide=[(0,'192967'),(.4,'3541B8'),(.69,'3882F8'),(.91,cyan),(1,frost)]
    gilt=[(0,'CE6329'),(.51,GOLD),(1,LEMON)]
    for s in SIDES:
        for j in range(5):
            k=j/4
            plume('Tidal fan',[(3.21,0,0,.163,.161),(2.03,.49-.26*k,s*.33,.47,.49),
                               (1.41-.52*k,1.63-.99*k,s*(1.77-.94*k),.483,.45),
                               (.68-.67*k,2.22-1.46*k,s*(2.33-1.39*k),.316,.33),
                               (.05-.77*sin(k*2.3),3.02-2.28*k,s*(2.91-1.93*k),.005,.005)],
                  tide,s,rim=cyan)
        plume('Filigree',[(2.82,.27,.15,.038,.04),(2.36,.806,.33*s+.17,.077,.069),
                           (1.79,1.904,1.77*s+.17,.078,.087),(.88,2.46,2.33*s+.16,.058,.067),
                           (.05,3.02,2.91*s,.008,.008)],gilt,s,'Gilt')
    for j in range(7):
        x=3.39+j*.726
        h=1.43+1.45*sin(j*.427)
        leaf('Cloud crest',[(x+.43,h-1.27,.05),(x,h-.38,.48),(x-.49,h+.11,.365),(x-1.23,h+.36,.014)],tide if j<5 else gilt)
    surf=body([(1.54,0,.01,.01),(1.94,0,.38,.31),(2.44,0,.563,.53),(3.91,.02,1.37,1.09),(5.94,.18,2.09,1.68),
               (7.69,.34,2.28,1.95),(9.17,.25,1.97,1.78),(10.11,.13,1.28,1.21),(10.44,.09,.53,.52),(10.48,.06,.013,.03)],
              [(-1,'FAF1FF'),(-.69,'98DEFF'),(-.52,'5DE1FF'),(-.44,'3481DA'),(-.19,'393FA5'),(.16,'212568'),(.64,lapis),(1,purple)])
    for s in SIDES:
        for j in range(6):
            k=j/5
            plume('Great wing',[(7.44,1.65,-.08,.17,.14),(6.42,2.21+.47*k,-.67+.46*k,.49,.43),
                                (5.25+.51*k,2.35+1.38*k,-1.86+1.56*k,.474,.46),
                                (4.29+.11*k,2.34+2.09*k,-2.66+2.31*k,.35,.29),
                                (3.41-.82*k,2.08+2.97*k,-2.97+2.58*k,.007,.007)],tide,s,rim=cyan)
        plume('Wing leading edge',[(7.64,1.74,.09,.09,.13),(6.69,2.89,.21,.212,.24),
                                   (5.76,3.87,.08,.218,.178),(4.23,4.66,-.18,.131,.118),
                                   (2.59,5.05,-.39,.005,.006)],gilt,s,'Gilt')
        for j in range(4):
            k=j/3
            plume('Wing covert',[(7.38,1.77,.021,.167,.126),(6.47,2.19+.62*k,-.36+.72*k,.36,.325),
                                 (5.88,2.46+1.14*k,-1.03+1.36*k,.341,.347),
                                 (4.63,2.45+1.74*k,-1.48+1.69*k,.008,.008)],
                  tide,s,rim=frost)
        for j in range(3):
            leaf('Temple',[(8.53,.55,.04,1.88*s),(7.92,.33+.26*j,.138,2.02*s),
                           (7.04-.33*j,.31+.43*j,.008,1.94*s)],gilt,fat=.69,finish='Gilt')
        leaf('Ventral',[(4.97,-.82,.11),(4.09,-1.45,.32),(2.74,-1.81,.005)],tide,.54*s)
    eye(8.76,1.61,1.42,.486,cyan,GOLD)
    # Celestial inlay on the crown and mantle.
    for s in SIDES:
        inlay(surf,'Nimbus',[(9.76,0),(9.12,.49),(8.42,.72),(7.78,.98)],gilt,s,.055)
        inlay(surf,'Wave',[(8.29,.762),(7.24,.71),(6.54,.66),(5.98,.93),(5.33,.91)],cyan,s,.043)
    for x,y,r in [(8.93,0,.39),(7.56,1.02,.183),(5.09,.64,.173)]:
        for s in (SIDES if y else (1,)):
            for w,h in [(1,.24),(.25,.92)]:
                plume('Astral',[(u,y,surf.dorsal(u,y)+.034,r*h*scale,.068*scale)
                                for u,scale in [(x-w*r,.01),(x,1),(x+w*r,.01)]],LEMON,s,'Gilt')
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
    for x,z,r in [(4.2,.47,.119),(5.59,.67,.17),(6.77,1.35,.148),(8.28,1.67,.146),(9.65,.73,.14)]:
        for s in SIDES:
            d=surf(x,z)*s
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
    ember=[(0,'521947'),(.48,'7F1745'),(.68,'C62633'),(.89,'FF6024'),(1,'FFC134')]
    blaze=[(0,'941638'),(.53,'EB3524'),(.76,'FF8917'),(.942,'FFDC3C'),(1,'FFFBC2')]
    def jewel(x,length,width,profile):
        # The gold bezel, lagoon enamel and star are aligned to the quill.
        for f,h,c in [(1,0,GOLD),(.77,.046,'053457'),(.54,.078,'08C8C0')]:
            rows=[]
            for t,r in [(-1,.01),(-.26,.88),(.24,1),(1,.01)]:
                u=t*length*f
                rows.append((x+u,0,profile(u)+h,width*f*r,.081*r))
            plume('Sun eye',rows,c,1,'Gilt')
        oval('Sparkle',x+.04,0,profile(.04)+.15,.055,.048,.041,WHITE,finish='Spark',n=16)
    # Fan the train in both planes, longest plumes on the centreline.
    for j in range(-5,6):
        k=abs(j)/5
        plume('Train',[(5.42,0,0,.18,.21),(3.38,.14*j,-.09-.36*k,.403,.405),
                       (1.21+.87*k,.33*j,.31-1.37*k,.391,.381),
                       (-.65+2.27*k,.517*j,.94-2.76*k,.009,.013)],
              sun if not j else (ember if abs(j)%2 else blaze), rim=GOLD)
    jewel(.82,.733,.254,lambda u:.823-.12*u-.12*u*u)
    for s in SIDES:
        x=4.84
        leaf('Hock',[(x,-.46,.42),(x-.29,-1.07,.36),(x-.67,-1.37,.21)],copper,s*.46,.91)
        leaf('Ankle',[(x-.42,-1.27,.17),(x-1,-1.51,.13),(x-1.15,-1.68,.08)],GOLD,s*.5,.87)
        for j in range(3):
            leaf('Claw',[(x-1.17,-1.58,.082),(x-.99+.16*j,-1.88+.07*j,.096),
                         (x-.73+.17*j,-2.07+.1*j,.06),(x-.69+.2*j,-2.23+.18*j,.005)],[(0,GOLD),(.55,amber),(.74,amber),(1,INK)],s*(.42+.12*j),.86)
    body([(2.91,-.19,.07,.06),(4.05,-.14,.67,.61),(5.85,-.06,1.19,1.09),(7.16,.15,1.32,1.14),
          (8.11,.59,1.11,.95),(8.82,.76,.61,.61),(9,.86,.01,.02)],
         [(-1,'FFF2C6'),(-.39,'FFDC58'),(-.07,GOLD),(.49,ORANGE),(1,ruby)])
    # Each pair uses the same curved planform, with a second tier of shorter
    # feathers that overlaps the roots of the primaries.
    for s in SIDES:
        tips=[(5.73,7.22),(4.21,6.98),(3.03,6.48),(2.14,5.81),(1.71,5.07),
              (1.54,4.3),(1.62,3.57),(2.01,2.97),(2.49,2.51),(2.91,2.13),
              (3.23,1.69),(3.64,1.32),(4.18,1.01)]
        for j,(tx,ty) in enumerate(tips):
            k=j/12
            x=7.47-2.83*k
            y=3.04-2.07*k
            z=2.37-1.95*k
            arch=sin(pi*k)
            end=6.05-6.37*k
            plume('Primary',[(6.56,.68,.48,.193,.192),(x,y,z,.519,.497),
                             (.58*x+.42*tx+.19,.56*y+.44*ty+.5*arch,.59*z+.41*end,.56-.11*k,.384),
                             (.29*x+.71*tx+.16,.28*y+.72*ty+.34*arch,.26*z+.74*end,.381-.112*k,.27),
                             (tx,ty,end,.006,.009)],
                  ember if j%3 else blaze,s,rim='FF9A22')
        for layer,count in enumerate([8,6,5]):
            for j in range(count):
                k=j/(count-1)
                x=6.62-3.12*k+.53*layer
                y=5.54-3.85*k-.99*layer*(1-k)
                plume(['Secondary','Greater covert','Shoulder'][layer],
                      [(6.83,.69,.57+.13*layer,.21,.23),
                       (7.22-1.73*k+.11*layer,1.65-.83*k,1.84-.756*k+.44*layer,.45,.4),
                       (.52*x+3.87-.65*k,.56*y+.92-.22*k,.86*(.56*y+.92-.22*k)+.54+.57*layer,.41,.33),
                       (x,y,.86*y+.58+.57*layer,.005,.008)],
                      [blaze,ember,sun][layer],s,rim=[GOLD,ORANGE,LEMON][layer])
        for j in range(3):
            k=j/2
            plume('Mantle feather',[(7.62,.36,1.14,.154,.17),(6.48-.12*k,.57+.73*k,2.23+1.27*k,.457,.332),
                                     (4.01+.91*k,.32+1.63*k,2.24+1.81*k,.007,.007)],ember,s,rim=GOLD)
        for j in range(3):
            k=j/2
            plume('Saddle',[(6.38,.23,1.03,.166,.14),(5.13+.33*k,.13+.48*k,1.21+.096*k,.32,.272),
                            (3.05+.71*k,.11+.77*k,.72+.149*k,.008,.009)],copper,s,rim=GOLD)
    oval('Crown',8.25,0,1.01,1.19,.967,1.014,[(-1,'F59420'),(.13,'FFDC42'),(.71,'FFF398'),(1,'FFFBDD')],12,n=48)
    for j in range(-2,3):
        k=abs(j)
        plume('Crest',[(8.56,0,1.68,.107,.107),(7.83,.27*j,2.52-.17*k,.29,.246),
                       (6.97+.28*k,.43*j,2.88-.08*k,.273,.231),
                       (5.21+.71*k,.768*j,3.58-.17*k,.008,.008)],sun if k==1 else blaze,rim=LEMON)
    for s in SIDES:
        for j in range(6):
            leaf('Hackle',[(8.44,.74,.138,s*.75),(7.93,.81-.16*j,.289,s*1.01),
                           (7.24-.07*j,.87-.22*j,.23,s*1.21),(6.61+.16*j,1.14-.44*j,.015,s*1.49)],
                 [(0,GOLD),(.63,'FFEC80'),(1,'FFFBD0')],fat=.69)
        for j in range(3):
            leaf('Mask',[(8.69,1.12,.075),(8.14,1.13-.15*j,.16),(7.31-.19*j,1.68-.37*j,.003)],dusk,s*.97,.73)
    eye(8.75,.953,1.407,.411,'10D7CD',DARK,56)
    for s in SIDES:
        plume('Brow',[(9.16,.63,1.54,.047,.047),(8.72,.705,1.81,.154,.162),
                      (8.26,1.067,1.92,.151,.131),(7.49,1.49,1.84,.007,.007)],[(0,ORANGE),(.44,LEMON),(1,WHITE)],s)
    jewel(7.62,.62,.251,lambda u:2.845-.55*u-.27*u*u)
    for s in SIDES:
        plume('Diadem',[(8.92,.02,1.93,.026,.032),(8.54,.331,2.045,.096,.087),
                        (8.02,.553,2.26,.079,.072),(7.36,.7,2.62,.005,.008)],sun,s,'Gilt')
    oval('Mandible',9.35,0,.643,.71,.51,.231,amber,-3)
    leaf('Beak',[(8.94,1.03,.211),(9.61,1.032,.46),(10.23,.85,.245),(10.61,.349,.004)],
         [(0,ORANGE),(.42,GOLD),(.49,saffron),(.63,'7F2536'),(.73,'321E3A'),(1,DARK)],fat=1.37)
    for s in SIDES:
        oval('Cere',9.61,s*.42,1.363,.113,.061,.075,'8E3431',-19)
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
            render(OUT/'hero-3q.png',(0,0,0),span*1.29,1800, 1300,(.84,-1,.49))
        col.hide_render=True
    finish(records)
    # Run the same entry point as the standalone top renderer.
    import runpy
    runpy.run_path(str(Path(__file__).with_name('top.py')),run_name='__main__')

if __name__=='__main__':
    build()
