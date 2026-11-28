"""Draw pixel equipment in each body frame. Coordinates describe cropped character anatomy."""
import math
import numpy as np
from PIL import Image, ImageDraw

# Front neck centre, jaw height, half shoulder width. Side poses use the forward shoulder.
FITS={
    'cat':(.42,.61,.24),'shiba':(.35,.53,.26),'rabbit':(.45,.49,.17),'otter':(.40,.54,.23),
    'calico':(.63,.49,.23),'siamese':(.69,.40,.16),'golden':(.64,.49,.23),'silver':(.43,.50,.23),
    'cowcat':(.68,.47,.20),'ragdoll':(.66,.48,.23),'maine':(.70,.49,.23),
    'corgi':(.72,.50,.18),'collie':(.72,.49,.22),'husky':(.63,.46,.21),'samoyed':(.71,.44,.22),
    'budgie':(.65,.43,.17),'cockatiel':(.77,.50,.15)
}
NECK=('scarf','bow','knit')
HEAD=('beret','daisy','star')
COLOURS={
    'scarf':('#254e49','#368e7b','#70c9aa','#a1e3c6','#2d7366'),
    'bow':('#713a34','#b65146','#df8170','#f0aa8a','#943d39'),
    'knit':('#78512f','#b58142','#dfad60','#efd18d','#916333')
}


def geometry(frame,pet,pose,i,count):
    left,top,right,bottom=frame.getbbox()
    w,h=right-left,bottom-top
    front_x,jaw,shoulder=FITS[pet]
    side=float(pose in ('walk','jump','run','fly','stretch'))
    if pose in ('ready','settle'):
        side=i/max(1,count-1)
        if pose=='settle':side=1-side
    bird=pet in ('budgie','cockatiel')
    if pose=='eat':
        dip=math.sin(math.pi*i/max(1,count-1))**2
        if pet in ('cat','shiba','rabbit','otter'): dip*=.63
        jaw+=.19*dip
        if pet not in ('cat','shiba','rabbit','otter','husky'):front_x+=.08*dip
    else:dip=0
    if pose=='groom' and pet=='cat':front_x,jaw=.52,.62
    if pose=='happy' and pet=='husky':front_x=.34
    if pet=='husky' and pose=='eat':front_x=.34
    if pose=='play' and pet=='otter':front_x=.52
    side_x=.72 if pet in ('cat','shiba','otter','husky','samoyed') else .78
    if bird:side_x=.71 if pet=='budgie' else .76
    x=left+w*((1-side)*front_x+side*side_x)
    y=top+h*(jaw*(1-side)+(.42 if bird else .53)*side)
    sx=max(3,min(w*shoulder*(1-side*.16),h*(.33 if not bird else .23)))
    depth=max(3,h*(.20 if not bird else .13)*(1-dip*.38))
    return x,y,sx,depth,side,dip,(left,top,w,h)


def neck_layer(frame,pet,pose,i,count,item):
    x,y,r,d,side,dip,_=geometry(frame,pet,pose,i,count)
    layer=Image.new('RGBA',frame.size)
    draw=ImageDraw.Draw(layer)
    edge,base,light,glint,shade=COLOURS[item]
    def p(u,v):
        # Side view wraps the rear edge around the shoulder and pitches it upward.
        return round(x+r*(u*(1-.10*side)+.13*side*v)), round(y+d*(v+.34*side*u))
    def polygon(points,colour,outline=None):draw.polygon([p(*pair) for pair in points],fill=colour,outline=outline)
    def stroke(points,colour):draw.line([p(*pair) for pair in points],fill=colour,width=1)
    if item=='scarf':
        polygon([(-1,-.20),(-.66,.05),(-.07,.21),(.48,.10),(1,-.15),(.94,.19),(.60,.43),(.07,1.07),(-.49,.57),(-.90,.21)],base,edge)
        polygon([(-.73,.13),(-.09,.34),(.71,.14),(.38,.49),(.08,.84),(-.26,.49)],light)
        stroke([(-.79,.04),(-.44,.15),(-.12,.21)],glint)
        stroke([(.55,.27),(.28,.41),(.07,.74)],shade)
    elif item=='knit':
        polygon([(-1,-.18),(-.42,.04),(.13,.12),(.73,-.02),(1,-.17),(.95,.36),(.35,.58),(-.12,.63),(-.70,.43),(-1,.25)],base,edge)
        for u in (-.77,-.52,-.26,0,.24,.52,.77):
            stroke([(u,.12 if abs(u)<.55 else .02),(u-.06,.35 if abs(u)<.55 else .19)],light)
    else:
        polygon([(-1,-.12),(-.46,.06),(.12,.15),(.68,.01),(1,-.12),(.91,.16),(.2,.37),(-.47,.27),(-.92,.11)],shade,edge)
        polygon([(-.57,.14),(-.18,.28),(.01,.37),(-.25,.48),(-.58,.70),(-.65,.43)],base,edge)
        polygon([(.48,.15),(.62,.28),(.56,.64),(.22,.51),(-.01,.39)],base,edge)
        polygon([(-.13,.26),(.13,.27),(.14,.47),(-.11,.50)],light,edge)
        stroke([(-.48,.27),(-.24,.37)],glint)
    pixels=np.array(layer)
    body=np.asarray(frame)
    yy,xx=np.indices(body.shape[:2]);u=(xx-x)/r
    # Restore the animal's jaw/ruff along the shallow U. The rear of the garment is
    # behind the body, while near-side fabric stays under foreground ears and feathers.
    collar_line=y+d*(.11-.27*np.minimum(1,u*u)+.34*side*u)
    if pet in ('samoyed','maine','ragdoll','collie'):
        collar_line+=1+np.where(((xx.astype(int)+int(x))%7)<2,1,0)
    if pet=='rabbit':
        collar_line+=np.where((u<-.57)|(u>.65),d*.46,0)
    if pet in ('budgie','cockatiel'):
        collar_line+=np.where(u<-.32,d*.38,0)
    if pose in ('eat','groom','sniff'):
        collar_line+=d*(dip*.94 if pose=='eat' else .30)*(1-np.minimum(1,abs(u)))
    pixels[(body[:,:,3]==0)|(yy<collar_line)]=0
    return Image.fromarray(pixels)


def head_layer(frame,pet,pose,i,count,item):
    x,_,r,_,side,_,(left,top,w,h)=geometry(frame,pet,pose,i,count)
    # Take the head crown in a local window; a high tail or wing may extend above it.
    alpha=np.asarray(frame)[:,:,3]>0
    xx0=max(0,round(x-r*.52));xx1=min(frame.width,round(x+r*.52)+1)
    ys=np.nonzero(alpha[:,xx0:xx1])[0]
    crown=float(np.percentile(ys,4)) if ys.size else top+h*.08
    if pet=='cockatiel':crown=max(crown,top+.20*h)
    layer=Image.new('RGBA',frame.size);draw=ImageDraw.Draw(layer)
    if item=='beret':
        span=max(4,round(r*1.05));cy=round(crown+1);cx=round(x-.20*r)
        def pos(u,v):return round(cx+u*span),round(cy+v*span)
        poly=lambda points,c:draw.polygon([pos(*pair) for pair in points],fill=c)
        poly([(-1,.12),(-1.04,-.10),(-.74,-.37),(-.26,-.60),(.4,-.62),(.9,-.40),(1,-.16),(.86,.12),(.40,.28),(-.52,.31)],'#743743')
        poly([(-.94,.04),(-.72,-.23),(-.16,-.48),(.44,-.49),(.84,-.29),(.87,-.07),(.33,.10),(-.55,.18)],'#c05b68')
        draw.line([pos(-.54,-.15),pos(-.10,-.36),pos(.24,-.37)],fill='#e99a96')
        draw.line([pos(.23,-.52),pos(.19,-.76)],fill='#753c47',width=2)
        pixels=np.array(layer);yy,xx=np.indices(alpha.shape)
        # Original front ear / crest stands in front of the crown at the near temple.
        pixels[alpha & (xx>x+.42*r)&(yy<crown+.07*h)]=0
        return Image.fromarray(pixels)
    cx=round(x+r*.67);cy=round(crown+.12*h);size=max(2,round(r*.35))
    if item=='daisy':
        draw.line([(cx,cy),(cx-size,cy+size)],fill='#526d45',width=2)
        for n in range(5):
            a=n*2*math.pi/5-.3
            a_x=cx+round(math.cos(a)*size*.65);a_y=cy+round(math.sin(a)*size*.65);rad=max(1,round(size*.48))
            draw.ellipse((a_x-rad,a_y-rad,a_x+rad,a_y+rad),fill='#fff0ce',outline='#947752')
        draw.ellipse((cx-1,cy-1,cx+1,cy+1),fill='#d69936')
    else:
        points=[]
        for n in range(10):
            angle=n*math.pi/5-math.pi/2;rad=size*(.46 if n%2 else 1)
            points.append((round(cx+rad*math.cos(angle)),round(cy+rad*math.sin(angle))))
        draw.polygon(points,fill='#ebba52',outline='#916333')
        draw.point((cx,cy-1),fill='#ffebaa')
    return layer


def draw_worn(frame,pet,pose,i,count,item):
    return neck_layer(frame,pet,pose,i,count,item) if item in NECK else head_layer(frame,pet,pose,i,count,item)
