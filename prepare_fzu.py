# 基础路网制备：把 WGS84 投影到 UTM 50N，筛选道路与 POI，建立接入边并对校内路网顶点采样。此脚本生成早期基础数据。
"""Read-only source ingestion. Run with project-local GIS packages on PYTHONPATH."""
import json, math, re, hashlib
from pathlib import Path
from collections import Counter, defaultdict
import shapefile, networkx as nx
from shapely.geometry import shape, Point, LineString, mapping
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

ROOT=Path('C:/Users/86173/Downloads/数据')
OUT=Path(__file__).parent/'dist'
def read(rel):return json.loads((ROOT/rel).read_text(encoding='utf-8-sig'))['features']
proj=Transformer.from_crs(4326,32650,always_xy=True).transform
inv=Transformer.from_crs(32650,4326,always_xy=True).transform
university=next(f for f in read('福州市POI/福州POI_高等学校_多边形.geojson') if f['properties'].get('@id')=='relation/12658065')
campus=transform(proj,shape(university['geometry']))
region=campus.buffer(3200)
display=campus.buffer(800).bounds
cx=(display[0]+display[2])/2;cy=(display[1]+display[3])/2
scale=min(920/(display[2]-display[0]),660/(display[3]-display[1]))
def screen(x,y):return [round(500+(x-cx)*scale,2),round(370-(y-cy)*scale,2)]
nodes=[];index={};edges=[];seen=set();roadcounts=Counter()
def node(xy):
 k=(round(xy[0],3),round(xy[1],3))
 if k not in index:
  i=len(nodes);index[k]=i;lon,lat=inv(*k);x,y=screen(*k);nodes.append(dict(id=i,x=x,y=y,lon=round(lon,7),lat=round(lat,7),east=k[0],north=k[1]))
 return index[k]
for f in read('福州市路网/福州市路网OSM.geojson'):
 p=f['properties'];g=f.get('geometry');hw=p.get('highway','')
 if not g or g['type'] not in ('LineString','MultiLineString') or not hw:continue
 if hw in ['motorway','motorway_link','trunk','trunk_link','construction','proposed','raceway'] or p.get('foot')=='no' or p.get('access') in ['no','private']:continue
 # Geographic bbox prefilter avoids projecting the entire city.
 coords=g['coordinates'] if g['type']=='LineString' else [c for part in g['coordinates'] for c in part]
 if not any(119.13<c[0]<119.25 and 26.0<c[1]<26.12 for c in coords):continue
 geom=transform(proj,shape(g)).intersection(region)
 parts=[geom] if geom.geom_type=='LineString' else list(geom.geoms) if hasattr(geom,'geoms') else []
 bike=hw!='steps' and p.get('bicycle')!='no'
 for line in parts:
  if line.geom_type!='LineString':continue
  for a,b in zip(line.coords,list(line.coords)[1:]):
   ia,ib=node(a),node(b)
   if ia==ib:continue
   key=(min(ia,ib),max(ia,ib),bike)
   if key in seen:continue
   seen.add(key);edges.append(dict(a=ia,b=ib,meters=round(math.dist(a,b),3),bike=bike,name=p.get('name',''),highway=hw));roadcounts[hw]+=1
lines=[LineString([(nodes[e['a']]['east'],nodes[e['a']]['north']),(nodes[e['b']]['east'],nodes[e['b']]['north'])]) for e in edges]
tree=STRtree(lines);attached=defaultdict(list);connectors=[];excluded=[]
def attach(xy,name,limit):
 point=Point(xy);j=int(tree.nearest(point));line=lines[j];distance=point.distance(line)
 if distance>limit:excluded.append(dict(name=name,snap_m=round(distance,1)));return None
 pos=line.project(point);q=line.interpolate(pos);junction=node(q.coords[0]);n=node(xy)
 attached[j].append((pos,junction))
 if n!=junction:connectors.append(dict(a=n,b=junction,meters=round(distance,3),bike=edges[j]['bike'],connector=True))
 return n,round(distance,1)
gates=[]
r=shapefile.Reader(str(ROOT/'福州市shp/福州大学校门.shp'),encoding='utf-8')
for i,s in enumerate(r.shapes()):
 lon,lat=s.points[0];xy=proj(lon,lat);res=attach(xy,f'校门 {i+1:02}',100)
 if res:gates.append(dict(id=len(gates),name=f'校门 {i+1:02}',node=res[0],pop=1,snap=res[1],lon=lon,lat=lat))
def category(p):
 typ=p.get('poi_type','');code=str(p.get('typecode',''));name=p.get('name','')
 if any(t in typ for t in ['图书馆','博物馆','美术馆','文化宫','文化馆','展览馆','书店']):return 'culture'
 if typ.startswith('餐饮服务'):return 'food'
 if typ.startswith('医疗保健服务') and any(t in typ for t in ['医院','诊所','卫生','药房','急救','疾病']):return 'medical'
 if '运动场馆' in typ:return 'sports'
 if typ.startswith('购物服务'):return 'commerce'
 return None
facilities=[];seenpoi=set();closed=0;near_counts=Counter()
for f in read('POI/闽侯县/闽侯县_POI_WGS84.geojson'):
 p=f['properties'];typ=category(p)
 if not typ:continue
 xy=proj(*f['geometry']['coordinates'])
 if campus.distance(Point(xy))>3000:continue
 if any(t in p['name'] for t in ['暂停营业','已关闭','已停业','已注销']):closed+=1;continue
 if p['poi_id'] in seenpoi:continue
 seenpoi.add(p['poi_id']);near_counts[typ]+=1
 res=attach(xy,p['name'],150)
 if res:facilities.append(dict(id=len(facilities),name=p['name'],type=typ,node=res[0],snap=res[1],sourceId=p['poi_id'],category=p['poi_type'],lon=round(f['geometry']['coordinates'][0],7),lat=round(f['geometry']['coordinates'][1],7)))
# Divide a source segment at every matched location; do not create junctions at grade-separated crossings.
split=[]
for i,e in enumerate(edges):
 stops=sorted(set([(0,e['a']),(lines[i].length,e['b'])]+attached[i]))
 for (da,a),(db,b) in zip(stops,stops[1:]):
  if a!=b and db-da>.001:split.append(dict(e,a=a,b=b,meters=round(db-da,3)))
edges=split+connectors
G=nx.Graph();G.add_nodes_from(range(len(nodes)))
for e in edges:
 if not G.has_edge(e['a'],e['b']) or G[e['a']][e['b']]['weight']>e['meters']:G.add_edge(e['a'],e['b'],weight=e['meters'])
reachable=set().union(*(nx.node_connected_component(G,d['node']) for d in gates))
# Candidate locations are real on-campus road vertices, sampled spatially. They are not approved construction parcels.
eligible=[n['id'] for n in nodes if n['id'] in reachable and campus.contains(Point(n['east'],n['north'])) and G.degree(n['id'])>=2]
selected=[]
if eligible:
 selected=[min(eligible,key=lambda i:Point(nodes[i]['east'],nodes[i]['north']).distance(campus.centroid))]
 while len(selected)<min(24,len(eligible)):
  best=max((i for i in eligible if i not in selected),key=lambda i:min((nodes[i]['east']-nodes[j]['east'])**2+(nodes[i]['north']-nodes[j]['north'])**2 for j in selected))
  selected.append(best)
candidates=[dict(id=i,node=n,name=f'候选点 {i+1:02}',area='校内路网采样') for i,n in enumerate(selected)]
def polygon_paths(geometry):
 parts=[geometry] if geometry.geom_type=='Polygon' else list(geometry.geoms)
 return [[screen(x,y) for x,y in ring.coords] for p in parts for ring in [p.exterior,*p.interiors]]
report=dict(region='福州大学旗山校区',boundarySource=university['properties']['@id'],crs='EPSG:4326',distanceCrs='EPSG:32650',areaKm2=round(campus.area/1e6,3),gates=len(gates),nodes=len(nodes),edges=len(edges),facilities=len(facilities),categories=dict(Counter(f['type'] for f in facilities)),candidateCount=len(candidates),poiBufferMeters=3000,roadBufferMeters=3200,excludedClosed=closed,excludedSnap=len(excluded),maxGateSnap=max(d['snap'] for d in gates),maxPoiSnap=max(f['snap'] for f in facilities),components=nx.number_connected_components(G),unreachablePois=sum(f['node'] not in reachable for f in facilities),populationAvailable=False,countsBeforeSnap=dict(near_counts),roadTypes=dict(roadcounts))
data=dict(meta=report,nodes=nodes,edges=edges,dorms=gates,facilities=facilities,candidates=candidates,boundary=polygon_paths(campus),metersPerPixel=1/scale)
OUT.mkdir(exist_ok=True)
(OUT/'fzu-data.js').write_text('window.FZU_DATA='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
(OUT/'data-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'campus-boundary.geojson').write_text(json.dumps(university,ensure_ascii=False),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False,indent=2));print('GATES',gates)
