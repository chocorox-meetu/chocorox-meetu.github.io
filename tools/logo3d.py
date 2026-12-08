"""Export Chocorox logo pieces as polygon contours for three.js extrusion.
Same construction as the 2D redraw: Poppins Medium letters, 'c' = left half of 'o',
lime smiley = lower half of 'o' ring + two lower-left quarter rings."""
import json, math
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen

FONT='/usr/share/fonts/truetype/google-fonts/Poppins-Medium.ttf'
t=TTFont(FONT); gs=t.getGlyphSet(); cm=t.getBestCmap()
U=1/2.077   # px per unit in the measured photo frame
class Flat(BasePen):
    def __init__(s,gs,fx): super().__init__(gs); s.c=[]; s.cur=None; s.fx=fx
    def _moveTo(s,p): s.cur=[s.fx(p)]; s.c.append(s.cur)
    def _lineTo(s,p): s.cur.append(s.fx(p))
    def _curveToOne(s,p1,p2,p3):
        p0=s._getCurrentPoint()
        for i in range(1,11):
            u=i/10; a=(1-u)**3; b=3*u*(1-u)**2; c=3*u*u*(1-u); d=u**3
            s.cur.append(s.fx((a*p0[0]+b*p1[0]+c*p2[0]+d*p3[0], a*p0[1]+b*p1[1]+c*p2[1]+d*p3[1])))
    def _qCurveToOne(s,p1,p2):
        p0=s._getCurrentPoint()
        for i in range(1,9):
            u=i/8; a=(1-u)**2; b=2*u*(1-u); c=u*u
            s.cur.append(s.fx((a*p0[0]+b*p1[0]+c*p2[0], a*p0[1]+b*p1[1]+c*p2[1])))
    def _closePath(s): pass
    def _endPath(s): pass
def bounds(ch):
    p=BoundsPen(gs); gs[cm[ord(ch)]].draw(p); return p.bounds
def area(c): return 0.5*sum(c[i][0]*c[(i+1)%len(c)][1]-c[(i+1)%len(c)][0]*c[i][1] for i in range(len(c)))
def glyph(ch,left_px,base_px,tweak=None):
    b=bounds(ch)
    # photo px -> logo units (y up): X = px/U, Y = -py/U
    def fx(p):
        x,y=p
        if tweak: x,y=tweak(x,y)
        px=left_px-b[0]*U + x*U; py=base_px - y*U
        return (round(px/U,2), round(-py/U,2))
    pen=Flat(gs,fx); gs[cm[ord(ch)]].draw(pen)
    cs=[c[:-1] if c[0]==c[-1] else c for c in pen.c]
    cs.sort(key=lambda c:-abs(area(c)))
    return {'outer':cs[0],'holes':cs[1:]}
ob=bounds('o')
# o ring ellipse params (outer from bounds; inner from inner contour bounds)
og=glyph('o',0,0)
ix=[p[0] for p in og['holes'][0]]; iy=[p[1] for p in og['holes'][0]]
ox=[p[0] for p in og['outer']]; oy=[p[1] for p in og['outer']]
ORX=(max(ox)-min(ox))/2; ORY=(max(oy)-min(oy))/2; IRX=(max(ix)-min(ix))/2; IRY=(max(iy)-min(iy))/2
OW=(ob[2]-ob[0])*U; OH=(ob[3]-ob[1])*U
def sector(cx,cy,a0,a1,n=40):
    # ring sector in logo units, angles in degrees (math convention, y up)
    pts=[]
    for i in range(n+1):
        a=math.radians(a0+(a1-a0)*i/n); pts.append((round(cx+ORX*math.cos(a),2),round(cy+ORY*math.sin(a),2)))
    for i in range(n,-1,-1):
        a=math.radians(a0+(a1-a0)*i/n); pts.append((round(cx+IRX*math.cos(a),2),round(cy+IRY*math.sin(a),2)))
    return {'outer':pts,'holes':[]}
B1=1518; B2=1858
def o_center(left_px,base_px):
    return ((left_px+OW/2)/U, -(base_px-(ob[3]+ob[1])/2*U)/U)
pieces=[]
def add(id,line,kind,shape): pieces.append(dict(id=id,line=line,kind=kind,**shape))
cx,cy=o_center(602,B1); add('c1',1,'letter',sector(cx,cy,90,270))
add('h',1,'letter',glyph('h',782,B1,lambda x,y:(x,y+30 if y>600 else y)))
add('o1',1,'letter',glyph('o',1075,B1))
cx,cy=o_center(1393,B1); add('c2',1,'letter',sector(cx,cy,90,270))
add('o2',1,'letter',glyph('o',1570,B1))
add('r',2,'letter',glyph('r',1118,B2,lambda x,y:(x+36*min(1,max(0,(x-189)/(354-189)))**1.0,y)))
add('o3',2,'letter',glyph('o',1292,B2))
add('x',2,'letter',glyph('x',1576,B2))
gL=785+8; gTop=B2-ob[3]*U
cx,cy=o_center(gL,B2); add('smile',2,'lime',sector(cx,cy,180,360))
eyeR=gL+OW+4
for i,ecx in enumerate((eyeR,eyeR-128)):
    add(f'eye{i}',2,'lime',sector(ecx/U, -(gTop+4)/U, 180, 270))
# normalise: centre on bbox, scale so logo width = 10
xs=[p[0] for pc in pieces for p in pc['outer']]; ys=[p[1] for pc in pieces for p in pc['outer']]
mx=(min(xs)+max(xs))/2; my=(min(ys)+max(ys))/2; S=10/(max(xs)-min(xs))
def N(p): return [round((p[0]-mx)*S,4), round((p[1]-my)*S,4)]
for pc in pieces:
    pc['outer']=[N(p) for p in pc['outer']]; pc['holes']=[[N(p) for p in h] for h in pc['holes']]
split=lambda B: round((-(B - 0.48*OH)/U - my)*S,4)
out=dict(pieces=pieces, split={'1':split(B1),'2':split(B2)}, stem=round(114*S,4),
         height=round((max(ys)-min(ys))*S,4), width=10)
json.dump(out,open('/home/claude/chocorox-site/assets/data/logo.json','w'),separators=(',',':'))
print('height',out['height'],'split',out['split'],'stem',out['stem'], 'pieces',len(pieces))
