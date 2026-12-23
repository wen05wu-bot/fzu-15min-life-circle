from pathlib import Path
import re
p=Path('dist/app.js');s=p.read_text(encoding='utf-8')
s=s.replace('dorm:0','dorm:5').replace('zoom:1.6','zoom:2.8')
s=s.replace("按5个校门等权评价，不代表学生人口覆盖","44栋参考定位楼栋与5个校门 · 出发点等权评价")
a=s.index("$('dorm').innerHTML=");b=s.index("$('categories').innerHTML=",a)
s=s[:a]+'''function renderOriginOptions(query=''){
 const groups=['明德苑','至诚苑','博学苑','远志苑','研究生公寓','校门'];
 $('dorm').innerHTML=groups.map(group=>{const items=M.dorms.filter(d=>d.group===group&&(!query||(d.name+d.group).includes(query)));return items.length?'<optgroup label="'+group+'">'+items.map(d=>'<option value="'+d.id+'">'+esc(d.name)+(d.kind==='building'?' · 参考定位':'')+'</option>').join('')+'</optgroup>':'';}).join('');
 if([...$('dorm').options].some(o=>Number(o.value)===state.dorm))$('dorm').value=state.dorm;
 $('originSearchHint').textContent=$('dorm').options.length?'匹配 '+$('dorm').options.length+' 个出发点':'未找到该楼号，请清空或换个关键词';
}
renderOriginOptions();
$('originSearch').oninput=e=>renderOriginOptions(e.target.value.trim());
function focusResidential(){const v=M.data.residentialView;state.zoom=Math.min(4,740/(v.height+75));state.panX=v.cx-500;state.panY=v.cy-370;applyViewport();}
$('residentialView').onclick=focusResidential;
$('campusView').onclick=()=>{state.zoom=1.6;state.panX=0;state.panY=0;applyViewport();};
$('expandMap').onclick=()=>{const expanded=document.querySelector('.map-column').classList.toggle('expanded-map');$('expandMap').textContent=expanded?'退出大图':'展开地图';$('expandMap').setAttribute('aria-pressed',expanded);};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.querySelector('.map-column').classList.remove('expanded-map');$('expandMap').textContent='展开地图';$('expandMap').setAttribute('aria-pressed','false');}});
'''+s[b:]
s=s.replace("state.dorm=Number(e.target.value);update();", "state.dorm=Number(e.target.value);update();const n=M.nodes[M.dorms[state.dorm].node];state.panX=n.x-500;state.panY=n.y-370;applyViewport();")
s=s.replace("$('dorm').value=state.dorm;$('count')", "$('originSearch').value='';renderOriginOptions();focusResidential();$('dorm').value=state.dorm;$('count')")
s=s.replace("M.dorms[state.dorm].name+' · 等权分析起点'","M.dorms[state.dorm].group+' '+M.dorms[state.dorm].name+' · '+M.dorms[state.dorm].positionNote")
s=s.replace('个校门','个出发点').replace('全部校门','全部出发点').replace('校门等权','出发点等权').replace('覆盖校门','覆盖出发点').replace('校门覆盖率','出发点覆盖率').replace('校门服务均衡度','出发点服务均衡度')
s=s.replace("$('locate').onclick=()=>{state.zoom=1.6;state.panX=0;state.panY=0;applyViewport();};","$('locate').onclick=focusResidential;")
s=s.replace('Math.min(3,state.zoom+.3)','Math.min(10,state.zoom+.6)').replace('Math.max(.5,state.zoom-.3)','Math.max(.5,state.zoom-.6)')
# Small annotated building symbols retain legibility when the map is zoomed into the residential area.
start=s.index('  for(const d of M.dorms){');end=s.index('  if(plan)for(',start)
s=s[:start]+'''  for(const d of M.dorms){const n=M.nodes[d.node],selected=d.id===state.dorm,isBuilding=d.kind==='building';s+=`<g class="map-marker" data-dorm="${d.id}" tabindex="0" role="button" aria-label="切换到${d.group}${d.name}"><title>${d.group} ${d.name}；${d.positionNote}</title><circle cx="${n.x}" cy="${n.y}" r="${selected?4.5:2.4}" fill="${selected?'#164a34':isBuilding?'#517986':'#486e5c'}" stroke="white" stroke-width=".7"/><text x="${n.x+3.3}" y="${n.y+1.6}" font-size="${selected?5:4}" fill="#193b2a" paint-order="stroke" stroke="#fff" stroke-width="1.3">${isBuilding?d.number:d.name}</text></g>`;}
'''+s[end:]
s=s.replace("'个人生活圈指数'","'出发点服务指数'")
s=s.replace("'起点校门'","'分析起点'").replace("'等权校门总数'","'等权出发点总数'").replace("['校门','等权权重'","['出发点','等权权重'")
s=s.replace('未提供宿舍人口。校门无正式名称，按源记录编号。','未提供宿舍人口。44栋楼为用户截图地标配准参考定位，非实测入口；5个校门保留源记录编号。')
s=s.replace("applyTheme();\n", "applyTheme();focusResidential();\n")
p.write_text(s,encoding='utf-8')
p=Path('dist/index.html');h=p.read_text(encoding='utf-8')
h=h.replace('分析起点（校门）','出发点（生活区楼栋 / 校门）').replace('校门覆盖率','出发点覆盖率').replace('已覆盖校门','已覆盖出发点').replace('个校门 · 等权评价','个出发点 · 等权评价').replace('校门服务均衡度','出发点均衡度').replace('个人生活圈指数','出发点服务指数').replace('覆盖更多校门','覆盖更多出发点')
h=h.replace('分析单位：5个校门（非学生人数） · 文化类POI仅1条，结果受数据完整性影响。','出发点：44栋楼 + 5个校门 · 楼栋为截图参考定位；未提供人数，按出发点等权分析。')
h=h.replace('<label class="field-label" for="dorm">','<label class="field-label" for="originSearch">查找楼号或生活区</label><input id="originSearch" type="search" placeholder="例如：53、博学苑" autocomplete="off"><p class="field-help" id="originSearchHint"></p><label class="field-label" for="dorm">')
h=h.replace('<div class="map-head">','<div class="map-head">').replace('<button id="layers"','<div class="map-actions"><button id="residentialView" class="map-button">生活区</button><button id="campusView" class="map-button">全校</button><button id="expandMap" class="map-button" aria-pressed="false">展开地图</button><button id="layers"')
h=h.replace('<span>生活圈图层</span></button></div>','<span>生活圈图层</span></button></div></div>')
h=h.replace('校门起点','楼栋 / 校门').replace('OSM 路网与边界 · 用户提供的 POI · 校门等权评价','OSM 路网与边界 · 楼栋为截图参考定位 · 出发点等权评价')
h=h.replace('没有宿舍或人数表，因此所有覆盖率、平均时间与均衡度均按5个校门等权计算，不代表学生人口覆盖。','新增用户两张截图中清晰可辨的44个楼号，按明德苑、至诚苑、博学苑、远志苑、研究生公寓分组。楼栋中心用截图地标与既有WGS84 POI配准，属于参考定位，不是实测入口；未臆造截图中缺失的楼号。5个原校门保留，共49个出发点。没有人数表，统计按49个点等权计算，不代表学生人口覆盖。')
h=h.replace('按同一组校门比较','按同一组49个出发点比较').replace('需要宿舍人口、完整文化设施和实地通行条件后','需要楼栋实测入口、宿舍人口、完整文化设施和实地通行条件后').replace('校门服务得分','出发点服务得分').replace('三个校门','三个出发点')
h=h.replace('<p class="method-note">','<p>楼栋配准：北图使用悦动健身俱乐部与蜜雪冰城两个地标作相似变换；南图使用茶百道、麦当劳、兴福兴超市与筑安商业中心四个地标作仿射变换。地标拟合残差不代表楼栋实际定位精度；楼栋分组依据截图区域，需实地核验。65号楼仅按截图标注纳入，不据此确认入住状态。楼栋连接最近道路，最长约44.1米，穿墙或出入口条件未核实。</p><p class="method-note">')
h=h.replace('查看数据处理报告</a>','查看数据处理报告</a> · <a href="residential-origins.geojson" download>下载楼栋参考点</a>')
p.write_text(h,encoding='utf-8')
