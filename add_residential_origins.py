# 使用地标配准楼栋参考位置，将楼栋接入道路并更新出发点数据和 GeoJSON。
"""Add screenshot-labelled buildings using POI-anchored image registration.
All positions are reference estimates, not surveyed entrances. Original inputs remain unchanged.
"""
import json,math
from pathlib import Path
import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString,Point
from shapely.strtree import STRtree

out=Path(__file__).parent/'dist'
data=json.loads((out/'fzu-data.js').read_text(encoding='utf-8')[len('window.FZU_DATA='):-1])
assert len(data['dorms'])==5,'This migration must only run on the original five-gate dataset.'
forward=Transformer.from_crs(4326,32650,always_xy=True).transform
inverse=Transformer.from_crs(32650,4326,always_xy=True).transform
# These are the point icons (not the text labels) in the user's screenshots.
north_px=np.array([[73,412],[803,371]])
north_geo=np.array([forward(119.18165554418236,26.059411485482734),forward(119.18733110463249,26.059703055301004)])
u=north_px[1]-north_px[0];v=north_geo[1]-north_geo[0]
# Screen y points south: similarity transform with reflection.
mat=np.array([[u[0],u[1]],[-u[1],u[0]]]);aa,bb=np.linalg.solve(mat,v)
north_matrix=np.array([[aa,bb],[bb,-aa]])
def north(p):return north_geo[0]+(np.array(p)-north_px[0])@north_matrix.T
south_px=np.array([[648,84,1],[671,194,1],[734,462,1],[206,618,1]])
south_geo=np.array([forward(*p) for p in [(119.1870387732126,26.056288236485997),(119.1871770981794,26.05567007019685),(119.1875710037887,26.054155760282644),(119.1842573550917,26.05327115449716)]])
south_matrix=np.linalg.lstsq(south_px,south_geo,rcond=None)[0]
def south(p):return np.array([*p,1])@south_matrix
# Only clearly numbered buildings in the screenshots are included; missing numbers are not inferred.
north_buildings={1:(785,102),2:(674,135),3:(802,145),4:(690,178),6:(705,231),7:(830,248),8:(722,282),10:(766,461),14:(782,563),16:(771,609),18:(779,663),19:(484,681),22:(780,760),53:(464,381),54:(487,335),55:(408,344),56:(478,282),57:(396,294),60:(466,177),61:(387,191),62:(459,111),63:(372,128),65:(559,14)}
south_buildings={23:(792,27),24:(671,26),25:(764,331),26:(650,333),30:(637,447),31:(749,550),32:(635,532),34:(624,590),35:(716,677),36:(588,660),37:(453,639),39:(452,571),40:(324,579),43:(335,425),45:(350,337),46:(210,294),48:(404,225),49:(187,239),50:(355,179),51:(405,139),64:(503,383)}
def group(num):
 if num<=8:return '明德苑'
 if num<=22:return '至诚苑'
 if num<=36:return '博学苑'
 if num<=51:return '远志苑'
 return '研究生公寓'
nodes=data['nodes'];edges=data['edges']
for g in data['dorms']:g.update(kind='gate',group='校门',positionNote='原校门SHP坐标')
scale=1/data['metersPerPixel'];anchor=nodes[0]
def screen(e,n):return [round(anchor['x']+(e-anchor['east'])*scale,2),round(anchor['y']-(n-anchor['north'])*scale,2)]
def addnode(e,n):
 lon,lat=inverse(e,n);x,y=screen(e,n);i=len(nodes);nodes.append(dict(id=i,x=x,y=y,east=e,north=n,lon=round(lon,7),lat=round(lat,7)));return i
records=[]
for image,buildings,convert in [('image1',north_buildings,north),('image2',south_buildings,south)]:
 for number,pixel in buildings.items():
  e,n=convert(pixel);records.append(dict(number=number,group=group(number),pixel=pixel,image=image,east=float(e),north=float(n)))
records.sort(key=lambda r:r['number'])
original_roads=[(i,e) for i,e in enumerate(edges) if not e.get('connector')]
lines=[LineString([(nodes[e['a']]['east'],nodes[e['a']]['north']),(nodes[e['b']]['east'],nodes[e['b']]['north'])]) for i,e in original_roads]
tree=STRtree(lines);attachments={};extra=[]
for r in records:
 point=Point(r['east'],r['north']);j=int(tree.nearest(point));idx,edge=original_roads[j];line=lines[j];pos=line.project(point);snap=line.interpolate(pos);distance=point.distance(snap)
 assert distance<150,(r['number'],distance)
 origin=addnode(r['east'],r['north'])
 if pos<1e-6:junction=edge['a']
 elif line.length-pos<1e-6:junction=edge['b']
 else:junction=addnode(snap.x,snap.y)
 attachments.setdefault(idx,[]).append((pos,junction));extra.append(dict(a=origin,b=junction,meters=round(distance,3),bike=edge['bike'],connector=True))
 lon,lat=inverse(r['east'],r['north']);r.update(lon=lon,lat=lat,snap=round(distance,1))
 data['dorms'].append(dict(id=len(data['dorms']),name=f"{r['number']}号楼",group=r['group'],kind='building',number=r['number'],node=origin,pop=1,snap=round(distance,1),lon=lon,lat=lat,positionNote='截图地标配准参考定位，非实测入口',image=r['image']))
new_edges=[]
for i,edge in enumerate(edges):
 if i not in attachments:new_edges.append(edge);continue
 a,b=nodes[edge['a']],nodes[edge['b']];length=math.hypot(a['east']-b['east'],a['north']-b['north'])
 stops=sorted([(0,edge['a']),(length,edge['b'])]+attachments[i])
 for (p,u),(q,v) in zip(stops,stops[1:]):
  if q-p>1e-6:new_edges.append(dict(edge,a=u,b=v,meters=edge['meters']*(q-p)/length))
data['edges']=new_edges+extra
all_buildings=[nodes[d['node']] for d in data['dorms'] if d['kind']=='building']
xs=[n['x'] for n in all_buildings];ys=[n['y'] for n in all_buildings]
data['residentialView']={'cx':(min(xs)+max(xs))/2,'cy':(min(ys)+max(ys))/2,'width':max(xs)-min(xs),'height':max(ys)-min(ys)}
data['meta'].update(origins=len(data['dorms']),buildings=len(records),originBasis='所列楼栋与校门等权，不代表学生人口',nodes=len(nodes),edges=len(data['edges']),buildingPositionMethod='用户截图中的楼号中心点，基于已提供WGS84 POI作平面配准；北图2地标相似变换，南图4地标仿射变换；非实测入口',southAnchorFitResidualMeters=[round(float(x),3) for x in np.linalg.norm(south_px@south_matrix-south_geo,axis=1)],northAnchors=['悦动健身俱乐部','蜜雪冰城(福大店，26.059703纬度记录)'],southAnchors=['茶百道(福州大学校内新店)','麦当劳(福州大学旗山校区店)','兴福兴超市(福州大学旗山校区店)','筑安商业中心'],maxBuildingSnapMeters=max(r['snap'] for r in records))
(out/'fzu-data.js').write_text('window.FZU_DATA='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
report=json.loads((out/'data-report.json').read_text(encoding='utf-8'));report.update(data['meta']);(out/'data-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(out/'residential-origins.geojson').write_text(json.dumps(dict(type='FeatureCollection',features=[dict(type='Feature',geometry=dict(type='Point',coordinates=[r['lon'],r['lat']]),properties=dict(name=f"{r['number']}号楼",group=r['group'],position_quality='reference_estimate',method='用户截图地标配准，非实测入口',source_image=r['image'],pixel=r['pixel'],snap_m=r['snap'])) for r in records]),ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(dict(buildings=len(records),totalOrigins=len(data['dorms']),maxSnap=max(r['snap'] for r in records),view=data['residentialView'],sample=records[:2]),ensure_ascii=False))
