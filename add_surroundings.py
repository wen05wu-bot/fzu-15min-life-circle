# 生成校区周边地图标注与几何，并补充旗山大道通行数据。
import json,math,shutil
from pathlib import Path
from collections import Counter
from shapely.geometry import shape,box,Point,LineString
from shapely.ops import transform
from pyproj import Transformer
import networkx as nx
out=Path('dist');root=Path('C:/Users/86173/Downloads/数据')
d=json.loads((out/'fzu-data.js').read_text(encoding='utf-8')[16:-1]);assert not d.get('surroundings')
N=d['nodes'];E=d['edges'];proj=Transformer.from_crs(4326,32650,always_xy=True).transform;inv=Transformer.from_crs(32650,4326,always_xy=True).transform
anchor=N[0];scale=1/d['metersPerPixel']
def screen(e,n):return [round(anchor['x']+(e-anchor['east'])*scale,2),round(anchor['y']-(n-anchor['north'])*scale,2)]
index={(round(n['east'],3),round(n['north'],3)):n['id'] for n in N}
def node(xy):
 k=tuple(round(v,3) for v in xy)
 if k not in index:
  i=len(N);index[k]=i;lon,lat=inv(*k);x,y=screen(*k);N.append(dict(id=i,east=k[0],north=k[1],lon=lon,lat=lat,x=x,y=y))
 return index[k]
area=box(119.182,26.042,119.215,26.074);area_m=transform(proj,area)
roads=json.loads((root/'福州市路网/福州市路网OSM.geojson').read_text(encoding='utf-8'))['features']
display=[];names={};added=[];seen={(min(e['a'],e['b']),max(e['a'],e['b'])) for e in E}
for f in roads:
 p=f['properties'];g=f.get('geometry');hw=p.get('highway','')
 if not g or g['type'] not in ['LineString','MultiLineString']:continue
 geom=shape(g)
 if not geom.intersects(area):continue
 clipped=transform(proj,geom).intersection(area_m)
 parts=[clipped] if clipped.geom_type=='LineString' else list(clipped.geoms) if hasattr(clipped,'geoms') else []
 for line in parts:
  if line.geom_type!='LineString':continue
  pts=list(line.coords);name=p.get('name','')
  if hw in ['trunk','trunk_link']:display.append(dict(points=[screen(*v) for v in pts],name=name))
  if name and name not in names and line.length>120:
   mid=line.interpolate(.5,normalized=True);names[name]=dict(name=name,xy=screen(mid.x,mid.y),kind='road')
  # Explicit teaching scenario: restore only the pictured urban avenue, never all trunk roads.
  if hw!='trunk' or name!='旗山大道' or p.get('foot')=='no' or p.get('access') in ['no','private'] or p.get('bridge')=='yes' or p.get('tunnel')=='yes':continue
  for a,b in zip(pts,pts[1:]):
   ia,ib=node(a),node(b);key=(min(ia,ib),max(ia,ib))
   if ia==ib or key in seen:continue
   seen.add(key);edge=dict(a=ia,b=ib,meters=round(math.dist(a,b),3),bike=p.get('bicycle')!='no',name=name,highway=hw,assumed=True,sourceId=p.get('@id'),assumption='截图所示城市道路通行情景；沿用OSM中心线，不代表已核实人行道')
   E.append(edge);added.append(edge)
landmarks=[];polys=[]
for file in ['福州POI_多边形.geojson','福州POI_点.geojson']:
 for f in json.loads((root/'福州市POI'/file).read_text(encoding='utf-8'))['features']:
  geom=shape(f['geometry']);p=f['properties'];name=p.get('name','')
  if not geom.intersects(area) or name=='福州大学':continue
  m=transform(proj,geom);center=m.representative_point()
  if name and (center.x>proj(119.197,26.06)[0] or center.y<proj(119.19,26.052)[1]):landmarks.append(dict(name=name,xy=screen(center.x,center.y),kind='place',source=p.get('@id')))
  if m.geom_type in ['Polygon','MultiPolygon']:
   for poly in [m] if m.geom_type=='Polygon' else m.geoms:
    polys.append(dict(name=name,points=[screen(*v) for v in poly.exterior.coords]))
poi=json.loads((root/'POI/闽侯县/闽侯县_POI_WGS84.geojson').read_text(encoding='utf-8'))['features']
terms=['大学城体育中心','轮船港滨公园-足球场','浦口村卫生所','博仕后时代购物广场(旗山大道)','建平村卫生所','归云书院','后山村礼堂','麦洁口腔','康佰家大药房(书香领寓店)','浦兴饭店','顺丰速运(浦兴路店)']
for term in terms:
 match=next((f for f in poi if f['properties'].get('name')==term and area.contains(shape(f['geometry']))),None)
 if match:landmarks.append(dict(name=term,xy=screen(*proj(*match['geometry']['coordinates'])),kind='place',source=match['properties'].get('poi_id')))
G=nx.Graph();G.add_nodes_from(range(len(N)))
for e in E:G.add_edge(e['a'],e['b'],weight=e['meters'])
reachable=set().union(*(nx.node_connected_component(G,g['node']) for g in d['dorms'][:5]))
d['meta'].update(nodes=len(N),edges=len(E),components=nx.number_connected_components(G),unreachablePois=sum(f['node'] not in reachable for f in d['facilities']),assumedUrbanSegments=len(added),surroundingMethod='原始OSM周边道路和POI；截图对照。旗山大道中心线仅作为可关闭的城市道路通行假设，未核实人行道与过街条件。')
d['surroundings']=dict(roads=display,labels=list(names.values())+landmarks,polygons=polys,assumedSegments=len(added),bounds=[screen(*proj(119.182,26.074)),screen(*proj(119.215,26.042))])
(out/'fzu-data.js').write_text('window.FZU_DATA='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
r=json.loads((out/'data-report.json').read_text(encoding='utf-8'));r.update(d['meta']);(out/'data-report.json').write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding='utf-8')
gate=d['dorms'][0];ds=nx.single_source_dijkstra_path_length(G,gate['node'],weight='weight')
print(json.dumps(dict(addedSegments=len(added),landmarks=len(landmarks),roadLabels=len(names),polygons=len(polys),gate1ToEastNode4414Meters=ds.get(4414)),ensure_ascii=False))
