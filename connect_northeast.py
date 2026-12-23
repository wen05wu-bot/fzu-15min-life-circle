# 将主要东北侧补全道路连接到用于最短路的图，并更新统计。
import json, math
from pathlib import Path
from shapely.geometry import shape, box, Point, LineString
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer
import networkx as nx

p=Path('dist/fzu-data.js'); d=json.loads(p.read_text(encoding='utf-8')[16:-1])
assert not d['meta'].get('northeastRouting')
N=d['nodes']; E=d['edges']; original=len(E)
proj=Transformer.from_crs(4326,32650,always_xy=True).transform
inv=Transformer.from_crs(32650,4326,always_xy=True).transform
area=box(119.179,26.0735,119.218,26.09); region=transform(proj,area)
points=[Point(n['east'],n['north']) for n in N]; tree=STRtree(points)
lines=[LineString([(N[e[k]]['east'],N[e[k]]['north']) for k in ['a','b']]) for e in E]
etree=STRtree(lines); index={(round(n['east'],3),round(n['north'],3)):n['id'] for n in N}
splits={}; added=[]; seen={tuple(sorted((e['a'],e['b']))) for e in E}
def node(xy):
 hits=tree.query(Point(xy).buffer(.02))
 for i in hits:
  if points[i].distance(Point(xy))<.02:return int(i)
 key=tuple(round(v,3) for v in xy)
 if key not in index:
  i=len(N); index[key]=i; lon,lat=inv(*key); a=N[0]
  N.append(dict(id=i,east=key[0],north=key[1],lon=lon,lat=lat,x=round(a['x']+(key[0]-a['east'])/d['metersPerPixel'],2),y=round(a['y']-(key[1]-a['north'])/d['metersPerPixel'],2)))
  for j in etree.query(Point(key).buffer(.02)):
   line=lines[j]
   if line.distance(Point(key))<.02 and .02<line.project(Point(key))<line.length-.02:splits.setdefault(int(j),set()).add(i)
 return index[key]
def graph():
 g=nx.Graph();g.add_nodes_from(range(len(N)))
 for e in E:g.add_edge(e['a'],e['b'],weight=e['meters'])
 return g
before=nx.single_source_dijkstra_path_length(graph(),d['dorms'][0]['node'],weight='weight')
raw=json.loads(Path('C:/Users/86173/Downloads/数据/福州市路网/福州市路网OSM.geojson').read_text(encoding='utf-8'))
for f in raw['features']:
 pr=f['properties']; geo=f.get('geometry'); hw=pr.get('highway','')
 if not geo or geo['type'] not in ['LineString','MultiLineString']:continue
 if hw in ['motorway','motorway_link','construction','proposed','raceway'] or pr.get('foot')=='no' or pr.get('access') in ['no','private']:continue
 assumed=hw in ['trunk','trunk_link']
 if assumed and (pr.get('name')!='国宾大道' or pr.get('bridge')=='yes' or pr.get('tunnel')=='yes'):continue
 geom=shape(geo)
 if not geom.intersects(area):continue
 clipped=transform(proj,geom).intersection(region)
 for line in [clipped] if clipped.geom_type=='LineString' else getattr(clipped,'geoms',[]):
  if line.geom_type!='LineString':continue
  coords=list(line.coords)
  for a,b in zip(coords,coords[1:]):
   segment=LineString([a,b])
   if segment.length<.02:continue
   ids={node(a),node(b)}
   ids.update(int(i) for i in tree.query(segment.buffer(.02)) if segment.distance(points[i])<.02)
   ids=sorted(ids,key=lambda i:segment.project(Point(N[i]['east'],N[i]['north'])))
   for u,v in zip(ids,ids[1:]):
    key=tuple(sorted((u,v))); xy=[(N[i]['east'],N[i]['north']) for i in [u,v]]; part=LineString(xy)
    if key in seen or part.length<.02:continue
    # Existing split edges already represent this road; do not bypass POI junctions.
    if any(lines[j].buffer(.025).covers(part) for j in etree.query(part)):continue
    seen.add(key); edge=dict(a=u,b=v,meters=round(part.length,3),bike=pr.get('bicycle')!='no',name=pr.get('name',''),highway=hw,sourceId=pr.get('@id'),northeast=True)
    if assumed:edge.update(assumed=True,assumption='城市道路中心线通行情景，未核实人行道与过街条件')
    added.append(edge)
rebuilt=[]
for j,e in enumerate(E):
 if j not in splits:rebuilt.append(e);continue
 ids=[e['a']]+sorted(splits[j],key=lambda i:lines[j].project(Point(N[i]['east'],N[i]['north'])))+[e['b']]
 for u,v in zip(ids,ids[1:]):
  if u!=v:rebuilt.append(dict(e,a=u,b=v,meters=round(math.hypot(N[u]['east']-N[v]['east'],N[u]['north']-N[v]['north']),3)))
E[:]=rebuilt+added
g=graph(); after=nx.single_source_dijkstra_path_length(g,d['dorms'][0]['node'],weight='weight')
report=dict(addedSegments=len(added),splitExistingEdges=len(splits),assumedSegments=sum(bool(e.get('assumed')) for e in added),gate1ReachableFacilitiesBefore=sum(before.get(f['node'],float('inf'))<=1200 for f in d['facilities']),gate1ReachableFacilitiesAfter=sum(after.get(f['node'],float('inf'))<=1200 for f in d['facilities']))
d['meta']['northeastRouting']=report
d['meta']['northeastSupplement']['basis']='原始OSM路网接入最短路径计算；国宾大道地面路段按城市通行情景估算；未添加无依据跨河与跨线连接'
d['meta'].update(nodes=len(N),edges=len(E),components=nx.number_connected_components(g),assumedUrbanSegments=sum(bool(e.get('assumed')) for e in E))
p.write_text('window.FZU_DATA='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
p=Path('dist/data-report.json'); r=json.loads(p.read_text(encoding='utf-8'));r.update(d['meta']);p.write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
