# 扩展东北侧道路、POI 和地图标签的显示范围。
import json
from pathlib import Path
from shapely.geometry import shape,box
from shapely.ops import transform
from pyproj import Transformer
out=Path('dist');root=Path('C:/Users/86173/Downloads/数据');p=out/'fzu-data.js'
d=json.loads(p.read_text(encoding='utf-8')[16:-1]);ctx=d['surroundings'];a=d['nodes'][0];scale=1/d['metersPerPixel'];proj=Transformer.from_crs(4326,32650,always_xy=True).transform
def screen(e,n):return [round(a['x']+(e-a['east'])*scale,2),round(a['y']-(n-a['north'])*scale,2)]
area=box(119.179,26.0735,119.218,26.09);projected=transform(proj,area)
roads=[];labels=[];polys=[];named=set()
for f in json.loads((root/'福州市路网/福州市路网OSM.geojson').read_text(encoding='utf-8'))['features']:
 g=f.get('geometry');pr=f['properties']
 if not g or g['type'] not in ['LineString','MultiLineString']:continue
 sh=shape(g)
 if not sh.intersects(area):continue
 clipped=transform(proj,sh).intersection(projected)
 for line in [clipped] if clipped.geom_type=='LineString' else getattr(clipped,'geoms',[]):
  if line.geom_type!='LineString':continue
  roads.append(dict(points=[screen(*xy) for xy in line.coords],name=pr.get('name',''),source=pr.get('@id')))
  name=pr.get('name','')
  if name and name not in named and line.length>100:
   mid=line.interpolate(.5,normalized=True);labels.append(dict(name=name,xy=screen(mid.x,mid.y),kind='road',source=pr.get('@id')));named.add(name)
for filename in ['福州POI_点.geojson','福州POI_多边形.geojson']:
 for f in json.loads((root/'福州市POI'/filename).read_text(encoding='utf-8'))['features']:
  geom=shape(f['geometry']);name=f['properties'].get('name','')
  if not geom.intersects(area):continue
  m=transform(proj,geom)
  if m.geom_type in ['Polygon','MultiPolygon']:
   for poly in [m] if m.geom_type=='Polygon' else m.geoms:polys.append(dict(name=name,points=[screen(*v) for v in poly.exterior.coords]))
  if name and name not in named and len(name)>2:
   pt=m.representative_point();labels.append(dict(name=name,xy=screen(pt.x,pt.y),kind='place',source=f['properties'].get('@id')));named.add(name)
poi=json.loads((root/'POI/闽侯县/闽侯县_POI_WGS84.geojson').read_text(encoding='utf-8'))['features']
terms=['上街中心卫生院','上街镇政府(公交站)','康佰家大药房(福晟钱隆城店)','世纪金源域景酒店','汪亚珠诊所','怡山','书香领寓','汇锋商业城','森屿牧白','大福的烧鸟','体云煎包店','陈森牛杂店','新航道','英泰','福禄坊']
for term in terms:
 f=next((f for f in poi if term in f['properties'].get('name','') and area.contains(shape(f['geometry']))),None)
 if f and f['properties']['name'] not in named:
  pr=f['properties'];labels.append(dict(name=pr['name'],xy=screen(*proj(*f['geometry']['coordinates'])),kind='place',source=pr.get('poi_id')));named.add(pr['name'])
ctx['northeastRoads']=roads;ctx['labels']+=labels;ctx['polygons']+=polys
ctx['bounds']=[screen(*proj(119.179,26.09)),screen(*proj(119.218,26.042))]
d['meta']['northeastSupplement']=dict(roadLines=len(roads),labels=len(labels),polygons=len(polys),basis='原始OSM路网与WGS84 POI；按用户东北侧截图选取区域，新增底图不自动改变路网通行权限')
p.write_text('window.FZU_DATA='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
p=out/'data-report.json';r=json.loads(p.read_text(encoding='utf-8'));r.update(d['meta']);p.write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding='utf-8')
p=out/'index.html';s=p.read_text(encoding='utf-8').replace('<p class="field-help">按路网通行时间计算可达范围 · 含补全情景时为估算</p>','');p.write_text(s,encoding='utf-8')
p=out/'app.js';s=p.read_text(encoding='utf-8').replace('nearby.slice(0,12).map','nearby.map').replace("'显示最近12处；'","'显示当前类别全部 '+nearby.length+' 处；'")
s=s.replace("let roads='',reach='',assumed='';", "let contextRoads='';for(const r of (M.data.surroundings.northeastRoads||[]))contextRoads+=r.points.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join(' ');s+='<path d=\"'+contextRoads+'\" fill=\"none\" stroke=\"#b0bdb5\" stroke-width=\"2\" vector-effect=\"non-scaling-stroke\"/>';\n  let roads='',reach='',assumed='';")
s=s.replace("'广兴路','国宾大道'","'广兴路','国宾大道','高新大道','福州大学城上街大道','溪源宫路','工贸路','新上街','邱阳东路','邱阳西路','沙墩路','杨桥西路','闽江大道'")
p.write_text(s,encoding='utf-8')
print(json.dumps(d['meta']['northeastSupplement'],ensure_ascii=False))
