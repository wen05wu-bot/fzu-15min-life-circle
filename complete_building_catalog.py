# 按楼号和示意图分区生成阶段性的楼栋索引，保留已有的可用定位。
import json
from pathlib import Path
out=Path('dist')
d=json.loads((out/'fzu-data.js').read_text(encoding='utf-8')[len('window.FZU_DATA='):-1])
known={v['number']:v for v in d['dorms'] if v.get('kind')=='building'}
sections=[
 {'name':'一区 · 明德苑','rows':[[2,1],[4,3],[6,5],[8,7]]},
 {'name':'二区 · 至诚苑','rows':[[10,9],[12,11],[14,13],[],[16,15],[18,17],[20,19],[22,21],[24,23]]},
 {'name':'三区 · 博学苑','rows':[[26,25],[28,27],[30,29],[],[32,31],[34,33],[36,35]]},
 {'name':'四区 · 远志苑附近','rows':[[49,50,51],[46,47,48],[44,45],[43,None,64],[],[42,41],[40,39],[38,37]]},
 {'name':'五区 · 研究生公寓','rows':[[63,62],[61,60],[59,58],[57,56],[55,54],[53,52]]},
 {'name':'一区、五区之间 · 示意列','rows':[[67],[66],[65]]},
]
neighbors={i:set() for i in range(1,68)};groups={}
for section in sections:
 rows=section['rows']
 for ri,row in enumerate(rows):
  for ci,n in enumerate(row):
   if n is None:continue
   groups[n]=section['name']
   for rj,cj in [(ri,ci-1),(ri,ci+1),(ri-1,ci),(ri+1,ci)]:
    if 0<=rj<len(rows) and 0<=cj<len(rows[rj]) and rows[rj][cj] is not None:neighbors[n].add(rows[rj][cj])
# Cross-column relationships indicate the diagram's layout only, not walkable links.
for a,b in [(67,60),(67,2),(66,58),(66,4),(66,6),(65,54),(65,52),(65,8)]:neighbors[a].add(b);neighbors[b].add(a)
catalog={'source':'用户提供的福州大学旗山校区校园导览示意图','relationMeaning':'同行/同列邻接排列及跨列邻近，不代表地理位置、距离或道路通行','sections':sections,'buildings':[]}
for i in range(1,68):
 k=known.get(i)
 catalog['buildings'].append(dict(number=i,name=f'{i}号楼',schematicGroup=groups[i],neighbors=sorted(neighbors[i]),originId=k['id'] if k else None,positionStatus='reference_estimate' if k else 'unlocated',coordinates=[k['lon'],k['lat']] if k else None))
assert len(groups)==67
(out/'building-catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding='utf-8')
(out/'building-catalog.js').write_text('window.BUILDING_CATALOG='+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
report=json.loads((out/'data-report.json').read_text(encoding='utf-8'));report.update(buildingCatalogCount=67,referenceLocatedBuildings=len(known),unlocatedBuildings=[i for i in range(1,68) if i not in known],schematicCoordinatesUsed=True);(out/'data-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('Added unlocated:',report['unlocatedBuildings'])
