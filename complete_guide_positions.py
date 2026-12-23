# 读取历史快照及导览图配准点，补齐阶段性楼栋数据和 GeoJSON。
"""Rebuild 67 reference origins, prioritizing the user's latest guide layout.
Schematic interpolation is approximate and is not surveyed geolocation.
"""
import json, subprocess
from pathlib import Path
import numpy as np
root=Path(__file__).parent
out=root/'dist'
old=json.loads((out/'fzu-data.js').read_text(encoding='utf-8')[16:-1])
known={d['number']:d for d in old['dorms'] if d.get('kind')=='building'}
assert len(known)==44
pixels={}
for left,right,y in [(2,1,734),(4,3,767),(6,5,799),(8,7,832)]:
 pixels[left]=(270,y);pixels[right]=(355,y)
for left,right,y in [(10,9,1008),(12,11,1038),(14,13,1071),(16,15,1137),(18,17,1168),(20,19,1201),(22,21,1234),(24,23,1267)]:
 pixels[left]=(263,y);pixels[right]=(354,y)
for left,right,y in [(26,25,1434),(28,27,1465),(30,29,1494),(32,31,1550),(34,33,1580),(36,35,1611)]:
 pixels[left]=(272,y);pixels[right]=(357,y)
pixels.update({49:(48,1417),50:(102,1409),51:(152,1400),46:(53,1446),47:(103,1438),48:(153,1430),44:(61,1474),45:(126,1470),43:(82,1503),64:(163,1493),42:(91,1570),41:(166,1569),40:(94,1594),39:(167,1595),38:(101,1620),37:(170,1620)})
for left,right,y in [(63,62,704),(61,60,735),(59,58,765),(57,56,795),(55,54,826),(53,52,855)]:
 pixels[left]=(66,y);pixels[right]=(152,y)
pixels.update({67:(209,735),66:(209,782),65:(209,830)})
assert sorted(pixels)==list(range(1,68))
zones=[list(range(1,9)),list(range(9,25)),list(range(25,37)),list(range(37,52))+[64],list(range(52,64)),[65,66,67]]
corrected={19,64,65}
estimates={}
for zone in zones:
 anchors=[n for n in zone if n in known and n not in corrected]
 if zone==[65,66,67]:anchors=[1,2,4,6,7,8,53,54,55,56,57,60,61,62,63]
 A=np.array([[*pixels[n],1] for n in anchors])
 B=np.array([[old['nodes'][known[n]['node']]['east'],old['nodes'][known[n]['node']]['north']] for n in anchors])
 fit=np.linalg.lstsq(A,B,rcond=None)[0]
 for n in zone:estimates[n]=np.array([*pixels[n],1])@fit
# Reuse the verified road attachment builder against the five-gate baseline.
git='C:/Users/86173/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/git/cmd/git.exe'
base=subprocess.check_output([git,'show','9022b29ba045fcd0d15ffb81983e276488d0a60c:dist/fzu-data.js'],cwd=root).decode('utf-8')
data=json.loads(base[16:-1])
source=(root/'add_residential_origins.py').read_text(encoding='utf-8')
pre=source[source.index('import json,math'):source.index('data=json.loads')]
setup=source[source.index('forward=Transformer'):source.index('# These are the point icons')]
group='''def group(num):
 if num<=8:return '一区 · 明德苑'
 if num<=24:return '二区 · 至诚苑'
 if num<=36:return '三区 · 博学苑'
 if num<=51 or num==64:return '四区 · 远志苑附近'
 if num<=63:return '五区 · 研究生公寓'
 return '一区、五区之间'
'''
node_code=source[source.index("nodes=data['nodes']"):source.index('records=[]')]
scope={'__file__':__file__,'data':data}
exec(pre+setup+group+node_code,scope)
records=[]
for num in range(1,68):
 if num in known and num not in corrected:
  node=old['nodes'][known[num]['node']];e,n=node['east'],node['north'];method='原详细地图参考定位'
 else:e,n=estimates[num];method='校园导览图分区近似配准'
 records.append(dict(number=num,group=scope['group'](num),pixel=pixels[num],image='campus-guide',east=float(e),north=float(n),method=method))
scope['records']=records
attach=source[source.index('original_roads='):source.index("data['meta'].update")]
exec(attach,scope)
data=scope['data']
for d in data['dorms']:
 if d.get('kind')=='building':
  d['positionNote']=records[d['number']-1]['method']+'，非实测入口'
  d['guidePixel']=pixels[d['number']]
data['meta'].update(origins=72,buildings=67,nodes=len(data['nodes']),edges=len(data['edges']),originBasis='67栋参考楼栋与5个校门等权，不代表学生人口',buildingPositionMethod='已有详细地图坐标为锚点，按用户最新校园导览图分区近似配准；补23栋并修正19、64、65号楼；非测绘坐标',maxBuildingSnapMeters=max(r['snap'] for r in records),guideCorrectedBuildings=sorted(corrected))
(out/'fzu-data.js').write_text('window.FZU_DATA='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
report=json.loads((out/'data-report.json').read_text(encoding='utf-8'));report.update(data['meta']);report.update(referenceLocatedBuildings=67,unlocatedBuildings=[],schematicCoordinatesUsed=True)
(out/'data-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(out/'residential-origins.geojson').write_text(json.dumps(dict(type='FeatureCollection',features=[dict(type='Feature',geometry=dict(type='Point',coordinates=[r['lon'],r['lat']]),properties=dict(name=f"{r['number']}号楼",group=r['group'],position_quality='reference_estimate',method=r['method'],source_image='campus-guide',pixel=r['pixel'],snap_m=r['snap'])) for r in records]),ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'buildings':67,'origins':72,'corrected':sorted(corrected),'maxSnap':data['meta']['maxBuildingSnapMeters']},ensure_ascii=False))
