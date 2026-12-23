from pathlib import Path
p=Path('dist/index.html');s=p.read_text(encoding='utf-8')
s=s.replace('出发点：44栋楼 + 5个校门 · 楼栋为截图参考定位；未提供人数，按出发点等权分析。','楼号已收录1–67：44栋参考定位，23栋仅邻接关系、待定位。分析仍按44栋楼 + 5个校门等权计算。')
s=s.replace('<button id="campusView"','<button id="buildingRelations" class="map-button">楼栋关系</button><button id="campusView"')
s=s.replace('未臆造截图中缺失的楼号。','另据校园导览示意图补齐1–67号楼，新增23栋仅记录楼号和图示邻近关系，坐标留空，不参与路线和覆盖计算。示意图不用于推算经纬度，也不修改原44栋的参考坐标。')
s=s.replace('<div class="toast"', '''<dialog id="buildingDialog" aria-labelledby="relationTitle"><div class="dialog-head"><span>67栋已收录 / 44栋参考定位 / 23栋待定位</span><button id="closeBuildingDialog" class="icon-button" aria-label="关闭楼栋关系">×</button></div><h2 id="relationTitle">楼栋关系</h2><p class="relation-note">仅按导览图整理邻接排列，不按比例，不代表实际位置、距离或道路连接。</p><p id="relationStatus"></p><p id="relationNeighbors"></p><button id="useRelationOrigin" class="button primary">设为分析出发点</button><div id="relationGrid"></div><p><a href="building-catalog.json" download>下载完整楼号及邻接关系</a> · 虚线为待定位楼栋，绿色边框为所选楼栋的图示邻近楼。</p></dialog>
<div class="toast"''')
s=s.replace('<script src="app.js"></script>','<script src="building-catalog.js"></script><script src="app.js"></script><script src="building-relations.js"></script>')
p.write_text(s,encoding='utf-8')
p=Path('dist/app.js');s=p.read_text(encoding='utf-8');a=s.index(" const groups=",s.index('function renderOriginOptions'));b=s.index('\n}\nrenderOriginOptions',a)
s=s[:a]+''' const entries=window.BUILDING_CATALOG.buildings.map(b=>({value:b.originId===null?'pending:'+b.number:String(b.originId),name:b.name,group:b.schematicGroup,label:b.name+(b.originId===null?' · 待定位（仅关系）':' · 参考定位')})).concat(M.dorms.filter(d=>d.kind!=='building').map(d=>({value:String(d.id),name:d.name,group:'校门',label:d.name})));
 const matches=d=>!query||(d.name+d.group).includes(query);
 const groups=[...new Set(entries.map(d=>d.group))];
 $('dorm').innerHTML=groups.map(group=>{const items=entries.filter(d=>d.group===group&&(d.value===String(state.dorm)||matches(d)));return items.length?'<optgroup label="'+esc(group)+'">'+items.map(d=>'<option value="'+d.value+'">'+esc(d.label)+'</option>').join('')+'</optgroup>':'';}).join('');
 $('dorm').value=String(state.dorm);
 const hits=entries.filter(matches).length;$('originSearchHint').textContent=hits?'匹配 '+hits+' 项 · 待定位楼栋可查看邻接关系':'未找到该楼号，已保留当前出发点';'''+s[b:]
s=s.replace("e=>{state.dorm=Number(e.target.value);update();", "e=>{if(e.target.value.startsWith('pending:')){const number=Number(e.target.value.split(':')[1]);e.target.value=String(state.dorm);showBuildingRelations(number);return;}state.dorm=Number(e.target.value);update();",1)
s=s.replace('44栋参考定位楼栋与5个出发点','44栋参考定位楼栋与5个校门')
p.write_text(s,encoding='utf-8')
p=Path('dist/workbench.css');s=p.read_text(encoding='utf-8');s+='''
/* Catalog is a schematic relationship diagram, never a geographic overlay. */
#buildingDialog{width:min(1040px,94vw);max-width:1040px;max-height:90vh;overflow:auto;padding:24px}#buildingDialog p{font-size:12px;line-height:1.7}.relation-note{padding:10px 12px;background:var(--paper);border-left:3px solid var(--green)}#relationGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:24px}.relation-zone{border-top:1px solid var(--line);padding-top:12px}.relation-zone h3{font-size:13px;margin:0 0 12px}.relation-rows{display:flex;flex-direction:column;gap:6px}.relation-row{display:flex;gap:8px}.relation-building,.relation-gap{flex:1;min-width:0}.relation-building{background:var(--paper);border:1px solid var(--line);border-radius:3px;padding:6px;color:var(--ink);font-size:16px;cursor:pointer}.relation-building small{display:block;font-size:10px;color:var(--muted);margin-top:2px}.relation-building.unlocated{border-style:dashed}.relation-building.neighbor{border:2px solid #628674}.relation-building.chosen{background:#245c43;color:white;border:2px solid #245c43}.relation-building.chosen small{color:white}.relation-building:focus-visible{outline:2px solid #927c3d;outline-offset:2px}.relation-break{height:12px}#useRelationOrigin[hidden]{display:none}
@media(max-width:760px){#relationGrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}#buildingDialog{padding:16px}.map-actions .map-button{flex:1 0 auto}}
@media(max-width:420px){#relationGrid{grid-template-columns:1fr 1fr;gap:12px}.relation-building{padding:5px 2px}.relation-zone h3{font-size:11px}}
''';p.write_text(s,encoding='utf-8')
