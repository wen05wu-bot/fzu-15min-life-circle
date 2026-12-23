import json,re
from pathlib import Path
out=Path('dist')
p=out/'fzu-data.js';d=json.loads(p.read_text(encoding='utf-8')[16:-1])
removed={x['node'] for x in d['dorms'] if x.get('number',0)>64}
d['dorms']=[x for x in d['dorms'] if x.get('number',0)<=64]
d['edges']=[e for e in d['edges'] if e['a'] not in removed and e['b'] not in removed]
d['meta'].update(origins=69,buildings=64,edges=len(d['edges']),originBasis='64栋楼与5个校门等权，不代表学生人口',guideCorrectedBuildings=[19,64],buildingPositionMethod='用户核实楼号范围为1—64；详细地图与导览图分区近似配准，非测绘坐标')
p.write_text('window.FZU_DATA='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
p=out/'building-catalog.json';c=json.loads(p.read_text(encoding='utf-8'));c['buildings']=[b for b in c['buildings'] if b['number']<=64]
for b in c['buildings']:b['neighbors']=[n for n in b['neighbors'] if n<=64]
for s in c['sections']:s['rows']=[[n for n in row if n is None or n<=64] for row in s['rows']]
c['sections']=[s for s in c['sections'] if any(any(n is not None for n in row) for row in s['rows'])]
p.write_text(json.dumps(c,ensure_ascii=False,indent=2),encoding='utf-8');(out/'building-catalog.js').write_text('window.BUILDING_CATALOG='+json.dumps(c,ensure_ascii=False,separators=(',',':'))+';',encoding='utf-8')
p=out/'residential-origins.geojson';g=json.loads(p.read_text(encoding='utf-8'));g['features']=[f for f in g['features'] if int(f['properties']['name'].replace('号楼',''))<=64];p.write_text(json.dumps(g,ensure_ascii=False,indent=2),encoding='utf-8')
p=out/'data-report.json';r=json.loads(p.read_text(encoding='utf-8'));r.update(d['meta']);r.update(buildingCatalogCount=64,referenceLocatedBuildings=64);p.write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding='utf-8')
p=out/'app.js';s=p.read_text(encoding='utf-8').replace('67栋参考定位楼栋','64栋楼').replace('67栋楼','64栋楼')
s=s.replace("label:b.name+(b.originId===null?' · 待定位（仅关系）':' · 参考定位')","label:b.name")
s=s.replace("M.dorms[state.dorm].name+' · '+M.dorms[state.dorm].positionNote","M.dorms[state.dorm].name")
s=s.replace('${d.group} ${d.name}；${d.positionNote}','${d.group} ${d.name}')
p.write_text(s,encoding='utf-8')
p=out/'building-relations.js';s=p.read_text(encoding='utf-8').replace("+'（参考定位）'",'').replace("+'<small>'+ (item.originId===null?'待定位':'参考点')+'</small></button>'","+'</button>'");p.write_text(s,encoding='utf-8')
p=out/'index.html';s=p.read_text(encoding='utf-8').replace('1—67','1—64').replace('67栋','64栋').replace('72个','69个')
s=s.replace('保留此前详细地图中41栋楼的参考坐标；新增23栋，修正19、64、65号楼位置。','保留此前详细地图中41栋楼的参考坐标；补充21栋，修正19、64号楼位置。')
s=s.replace('；65—67号楼位于一区与五区之间','').replace('1—64号楼已上图 · 全部为参考位置','1—64号楼已上图')
p.write_text(s,encoding='utf-8')
p=Path('verify-fzu.cjs');s=p.read_text(encoding='utf-8').replace('length,72','length,69').replace('population,72','population,69').replace('covered<=72','covered<=69');p.write_text(s,encoding='utf-8')
assert len(d['dorms'])==69 and len(c['buildings'])==64 and len(g['features'])==64
assert [b['number'] for b in c['buildings']]==list(range(1,65))
print('64 buildings, 5 gates; suffixes removed.')
