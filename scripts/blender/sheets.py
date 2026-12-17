"""Typeset the Blender plate and an additional equal-frame specimen index."""
from pathlib import Path
from math import sin, exp
import json
import random
import sys
from PIL import Image, ImageFont, ImageDraw

tmp,out=map(Path,sys.argv[1:])
data=json.loads((tmp/'index.json').read_text())
sys.dont_write_bytecode=True
from stages import IDS, NAMES, PENG_FRAME_SCALE
from plates import read_plate
ivory='#F2FBFA'
gold='#FFD383'
aqua='#87D7DE'
rule='#33596D'

def font(size,cn=False):
    path='Hiragino Sans GB' if cn else 'Avenir Next'
    return ImageFont.truetype('/System/Library/Fonts/'+path+'.ttc',size,index=2)

def ocean(w,h):
    im=Image.new('RGB',(w//8,h//8))
    rng=random.Random(66)
    for j in range(im.height):
        y=j/im.height
        for i in range(im.width):
            x=i/im.width
            light=exp(-((x-.36)**2*5+y*y*6))
            haze=exp(-((x-.79)**2*20+(y-.57)**2*12))
            beam=(max(0,sin(49*(x+.29*y)))**5+.8*max(0,sin(92*(x+.31*y)))**7)*light
            im.putpixel((i,j),(int(6+2*light+6*haze),int(21+36*light+19*haze+6*beam),
                               int(43+33*light+24*haze+6*beam)))
    im=im.resize((w,h),Image.Resampling.BICUBIC)
    pen=ImageDraw.Draw(im,'RGBA')
    for _ in range(1850):
        x,y=rng.randrange(w),rng.randrange(h)
        r=rng.choice([1,1,1,2,3,4])
        pen.ellipse((x-r,y-r,x+r,y+r), fill=(160,231,247,rng.randrange(12,72)))
    for j in range(12):
        pen.line([(x,h-33-j*6+36*sin(x/232+j*.095)+25*sin(x/478)) for x in range(0,w,3)],
                 fill=(73,180,212,55-j*3),width=2)
    return im

def label(pen,x,y,i,ratio=True):
    title=NAMES[i]
    f=font(47,True)
    w=pen.textlength(title,font=f)
    pen.text((x-w/2+17,y),f'{i+1:02d}',font=font(43),fill=gold,anchor='rm')
    pen.text((x-w/2+36,y),title,font=f,fill=ivory,anchor='lm')
    if ratio:
        pen.text((x,y+54),f"{data[i]['length']:.2f} ×",font=font(32),fill=aqua,anchor='mm')

def heading(pen,w,tag):
    pen.text((89,119),'大鱼吞噬进化',font=font(92,True),fill=ivory,anchor='lm')
    pen.line((698,80,698,162),fill=aqua,width=3)
    pen.text((755,96),'扶摇出海',font=font(46,True),fill=gold,anchor='lm')
    pen.text((757,155),'A   /   0 1   —   0 8',font=font(26),fill=aqua,anchor='lm')
    pen.text((w-90,123),tag,font=font(39,True),fill=aqua,anchor='rm')
    pen.line((90,233,w-90,233),fill=rule,width=2)

def plate():
    layer=read_plate(tmp/'plate.png',1820)
    im=ocean(*layer.size)
    im.paste(layer,mask=layer.getchannel('A'))
    pen=ImageDraw.Draw(im)
    heading(pen,im.width,'八阶体长对照   /   同比例侧视')
    for y in (690,1280):
        pen.line((90,y,1770,y),fill=rule,width=2)
    pen.line((1820,290,1820,2090),fill=rule,width=2)
    for i,row in enumerate(data):
        label(pen,*row['label'],i)
    for x in (2410,3710):
        pen.line((x-111,2040,x+111,2040),fill=rule,width=2)
        pen.polygon([(x,2029),(x-9,2040),(x,2051),(x+9,2040)],fill=gold)
    im.save(out/'contact-sheet.png')

def details():
    im=ocean(3580,1625)
    pen=ImageDraw.Draw(im)
    heading(pen,im.width,'形态细览   /   分别放大')
    for i,row in enumerate(data):
        x,y=470+880*(i%4),549+665*(i//4)
        src=Image.open(out/row['path']).convert('RGBA')
        tile=src.crop(src.getchannel('A').getbbox())
        scale=PENG_FRAME_SCALE if IDS[i]=='peng' else 1
        tile.thumbnail((round(742*scale),round(513*scale)),Image.Resampling.LANCZOS)
        im.paste(tile,(x-tile.width//2,y-tile.height//2),tile.getchannel('A'))
        label(pen,x,y+307,i,False)
    im.save(out/'detail-sheet.png')

plate()
details()
