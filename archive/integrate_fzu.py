from pathlib import Path
import re
p=Path('dist/model.js');s=p.read_text(encoding='utf-8')
start=s.index('  const id=');end=s.index('  const population=')
replacement='''  const data=root.FZU_DATA;
  const {nodes,edges,dorms,facilities,candidates}=data;
  const blocked=()=>false;
  const adjacency=nodes.map(()=>[]);
  edges.forEach(e=>{adjacency[e.a].push([e.b,e.meters,e.bike]);adjacency[e.b].push([e.a,e.meters,e.bike]);});
  const cache=new Map();
  function distancesFrom(source,mode='walk'){
    const key=source+':'+mode;if(cache.has(key))return cache.get(key);
    const d=new Float64Array(nodes.length).fill(Infinity);d[source]=0;const heap=[];
    function push(pair){let i=heap.length;heap.push(pair);while(i){let p=(i-1)>>1;if(heap[p][0]<=pair[0])break;heap[i]=heap[p];i=p;}heap[i]=pair;}
    function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=last[0])break;heap[i]=heap[c];i=c;}heap[i]=last;}return first;}
    push([0,source]);while(heap.length){const [cost,u]=pop();if(cost!==d[u])continue;for(const [v,len,bike] of adjacency[u]){if(mode==='bike'&&!bike)continue;const alt=cost+len;if(alt<d[v]){d[v]=alt;push([alt,v]);}}}
    cache.set(key,d);return d;
  }
  const distances=new Proxy({}, {get:(_,key)=>distancesFrom(Number(key))});
  const distance=(a,b,mode='walk')=>distancesFrom(a,mode)[b];
  const nearCache=new Map();
'''
s=s[:start]+replacement+s[end:]
a=s.index('  function nearest(');b=s.index('  function weightedGini',a)
s=s[:a]+'''  function nearest(node,type,mode='walk',extra=[]){
    const key=node+':'+type+':'+mode;let m=nearCache.get(key);
    if(m===undefined){m=Infinity;const ds=distancesFrom(node,mode);for(const f of facilities)if(f.type===type)m=Math.min(m,ds[f.node]);nearCache.set(key,m);}
    for(const n of extra)m=Math.min(m,distance(node,n,mode));return m/speed(mode);
  }
'''+s[b:]
s=s.replace('Number.isFinite(distances[d.node][c.node])','Number.isFinite(distance(d.node,c.node,mode))')
s=s.replace('speed,blocked};','speed,blocked,distance,distancesFrom,data};')
p.write_text(s,encoding='utf-8')
p=Path('dist/app.js');s=p.read_text(encoding='utf-8').replace('dorm:6','dorm:0')
s=s.replace("const fmt=n=>", "const esc=v=>String(v).replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]));\nconst fmt=n=>")
s=s.replace('公共服务可达性分析 · 合成数据演示','福州大学旗山校区 · 真实校门与路网数据')
s=s.replace('按出发位置与需求权重评估公共服务','按5个校门等权评价，不代表学生人口覆盖')
s=s.replace('比较24个候选位置，模拟新增设施后的服务覆盖','校内路网候选点模拟 · 不代表实际可建设用地')
s=s.replace('${d.name} · ${fmt(d.pop)}人','${esc(d.name)}').replace("M.dorms[state.dorm].name+' · '+fmt(M.dorms[state.dorm].pop)+'人'","M.dorms[state.dorm].name+' · 等权分析起点'")
s=s.replace('M.distances[M.dorms[state.dorm].node][f.node]','M.distance(M.dorms[state.dorm].node,f.node,state.mode)').replace('M.distances[M.dorms[state.dorm].node][p.node]','M.distance(M.dorms[state.dorm].node,p.node,state.mode)')
s=s.replace('nearby.map(f=>','nearby.slice(0,12).map(f=>').replace('${f.name}', '${esc(f.name)}')
s=s.replace("fixed(f.time)}′", "Number.isFinite(f.time)?fixed(f.time)+'′':'不连通'}")
s=s.replace('${blind.length}处宿舍、${fmt(uncovered)}名学生暂未获得15分钟','${blind.length}个校门未达到15分钟').replace('全部宿舍已获得','全部校门已达到').replace('新增设施可以优先回应这些需求。','这是校门等权评价；不代表校内学生覆盖。')
s=s.replace("' 人</td>'","' 个</td>'")
s=s.replace('五类公共服务均在15分钟范围内','数据中五类服务均在15分钟范围内')
s=s.replace("+'设施';", "+'设施';")
s=s.replace("$('mapDescription').textContent=type.name+'设施 · '+(state.mode==='walk'?'步行':'骑行')+'15分钟可达范围';", "$('mapDescription').textContent=type.name+' '+M.facilities.filter(f=>f.type===state.type).length+'处 · '+(state.mode==='walk'?'步行':'骑行')+'15分钟路网';")
s=s.replace("$('reachableCount').textContent=nearby.filter(f=>f.time<=15).length;", "$('reachableCount').textContent=nearby.filter(f=>f.time<=15).length;document.getElementById('facilityHint').textContent='显示最近12处；'+nearby.filter(f=>!Number.isFinite(f.time)).length+'处与当前起点不连通。';")
start=s.index('function drawMap(){');end=s.index('function markerAction(',start)
s=s[:start]+'''function drawMap(){
  const ds=M.distancesFrom(M.dorms[state.dorm].node,state.mode),limit=15*M.speed(state.mode),plan=state.simulation?.plans[state.plan];
  $('mapPlanBanner').hidden=!plan;if(plan)$('mapPlanBanner').innerHTML='<strong>'+objectiveNames[state.plan]+'</strong><span>新增'+plan.points.length+'个 · 校门覆盖率 '+fixed(plan.metrics.coverage)+'%</span>';
  let s='<rect x="-3000" y="-3000" width="7000" height="7000" fill="#f1f3ef"/>';
  const path=pts=>pts.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join(' ')+'Z';
  s+='<path d="'+M.data.boundary.map(path).join(' ')+'" fill="#e1ebde" fill-rule="evenodd" stroke="#66846d" stroke-width="2" stroke-dasharray="7 4"/>';
  let roads='',reach='';
  for(const e of M.edges){if(e.connector)continue;const a=M.nodes[e.a],b=M.nodes[e.b];roads+='M'+a.x+' '+a.y+'L'+b.x+' '+b.y;
    if(!state.layer||(state.mode==='bike'&&!e.bike))continue;
    for(const [u,v] of [[e.a,e.b],[e.b,e.a]]){if(ds[u]>limit)continue;const from=M.nodes[u],to=M.nodes[v],t=Math.min(1,(limit-ds[u])/e.meters);reach+='M'+from.x+' '+from.y+'L'+(from.x+(to.x-from.x)*t)+' '+(from.y+(to.y-from.y)*t);}
  }
  s+='<path d="'+roads+'" fill="none" stroke="#cbd2cb" stroke-width="2.5" stroke-linecap="round"/><path d="'+roads+'" fill="none" stroke="#fff" stroke-width="1.1"/>';
  s+='<path d="'+reach+'" fill="none" stroke="#34815b" stroke-width="3.5" opacity=".85" stroke-linecap="round"/>';
  for(const f of M.facilities){if(f.type!==state.type)continue;const n=M.nodes[f.node],color=M.types.find(t=>t.id===f.type).color;s+=`<g class="map-marker" data-facility="${f.id}" tabindex="0" role="button" aria-label="查看${esc(f.name)}"><title>${esc(f.name)}</title><circle cx="${n.x}" cy="${n.y}" r="4" fill="${color}" stroke="white" stroke-width="1"/></g>`;}
  for(const d of M.dorms){const n=M.nodes[d.node],selected=d.id===state.dorm;s+=`<g class="map-marker" data-dorm="${d.id}" tabindex="0" role="button" aria-label="切换到${d.name}"><circle cx="${n.x}" cy="${n.y}" r="${selected?11:7}" fill="${selected?'#164a34':'#486e5c'}" stroke="white" stroke-width="2"/><text x="${n.x+13}" y="${n.y+4}" font-size="11" fill="#193b2a" paint-order="stroke" stroke="#fff" stroke-width="3">${d.name}</text></g>`;}
  if(plan)for(const [i,p] of plan.points.entries()){const n=M.nodes[p.node];s+=`<g class="map-marker" data-proposed="${p.id}" tabindex="0" role="button" aria-label="查看推荐点P${i+1}"><circle cx="${n.x}" cy="${n.y}" r="12" fill="#526db4" stroke="white" stroke-width="2"/><text x="${n.x}" y="${n.y+4}" text-anchor="middle" font-size="10" fill="white">P${i+1}</text></g>`;}
  s+='<text x="500" y="370" text-anchor="middle" font-size="17" fill="#4a6550" paint-order="stroke" stroke="#f5f7f2" stroke-width="3" pointer-events="none">福州大学旗山校区</text>';
  $('map').innerHTML=s;applyViewport();
}
'''+s[end:]
s=s.replace('popup(f.name,','popup(esc(f.name),').replace('popup(p.name+','popup(esc(p.name)+')
s=s.replace("state.zoom=Math.max(1,state.zoom-.3);if(state.zoom===1)","state.zoom=Math.max(.5,state.zoom-.3);if(state.zoom<=1)")
s=s.replace('合成演示数据，不对应真实区域','用户提供的OSM校区边界/路网、校门SHP及闽侯县WGS84 POI；候选设施为模拟')
s=s.replace('学生总数','等权校门总数').replace('起点宿舍','起点校门').replace('覆盖学生(人)','覆盖校门(个)').replace("['宿舍','学生人数'","['校门','等权权重'").replace('人口加权','校门等权').replace('三处宿舍','三个校门')
s=s.replace("['大学城15分钟生活圈分析报告']","['福州大学旗山校区15分钟生活圈分析报告']")
s=s.replace("['公平优先目标'","['数据限制','文化类POI仅1条，路网存在断开；未提供宿舍人口。校门无正式名称，按源记录编号。POI接入道路使用不超过150米的直线近似，未核实围墙、门禁与营业状态。'],['公平优先目标'")
p.write_text(s,encoding='utf-8')
p=Path('dist/index.html');h=p.read_text(encoding='utf-8')
h=h.replace('<script src="model.js">','<script src="fzu-data.js"></script><script src="model.js">')
h=h.replace('大学城 · 15分钟生活圈','福州大学旗山校区 · 15分钟生活圈').replace('<span>大学城<span','<span>福州大学<span').replace('生活圈实验室 / CAMPUS ATLAS','旗山校区 / CAMPUS ATLAS')
h=h.replace('公共服务可达性分析 · 合成数据演示','福州大学旗山校区 · 真实校门与路网数据')
h=h.replace('服务覆盖率','校门覆盖率').replace('已覆盖学生','已覆盖校门').replace('<small>人</small>','<small>个</small>').replace('名学生 · 人口加权','个校门 · 等权评价').replace('综合服务公平性','校门服务均衡度').replace('加权基尼系数','等权基尼系数')
h=h.replace('大学城服务地图','旗山校区服务地图').replace('演示大学城路网、宿舍和设施分布地图','福州大学旗山校区真实边界、校门、路网及设施地图').replace('示意大学城 <span class="map-note-detail">/ 非真实地理区域</span>','旗山校区边界 <span class="map-note-detail">/ OSM · WGS84</span>')
h=h.replace('路段约 150-210 米','北 ↑ · UTM 50N 距离计算').replace('学生宿舍','校门起点').replace('我的出发位置','分析起点（校门）')
h=h.replace('<div id="facilityList" class="facility-list"></div>','<div id="facilityList" class="facility-list"></div><p class="field-help" id="facilityHint"></p>')
h=h.replace('24个候选位置 · 最多新增3个设施','24个校内路网采样点 · 不代表可建设用地')
h=h.replace('演示数据仅用于课程展示与方法验证 · 根据《大学城动态》建设','OSM 路网与边界 · 用户提供的 POI · 校门等权评价')
start=h.index('<dialog id="methodDialog">');end=h.index('<div class="toast"',start)
h=h[:start]+'''<dialog id="methodDialog"><div class="dialog-head"><span>福州大学旗山校区</span><button id="closeDialog" class="icon-button" aria-label="关闭">×</button></div><h2>数据与计算方法</h2>
<p>研究区域采用用户提供的 OSM 福州大学旗山校区多面边界，面积约2.203平方公里。校门图层有5个点但没有正式门名，按源记录顺序编号。没有宿舍或人数表，因此所有覆盖率、平均时间与均衡度均按5个校门等权计算，不代表学生人口覆盖。</p>
<div class="method-grid"><article><h3>真实数据来源</h3><p>福州POI_高等学校_多边形.geojson（OSM relation/12658065）；福州大学校门.shp；福州市路网OSM.geojson；闽侯县_POI_WGS84.geojson。POI已由提供者从GCJ-02近似转换为WGS84，本次不重复纠偏。</p></article>
<article><h3>范围与路网</h3><p>校区外扩3公里筛选设施、3.2公里截取道路，保留校外服务机会。按共享顶点建立路网，不把所有平面交叉自动连通。排除高速、主干快速路、施工及禁止步行/私人道路；骑行另外排除台阶和禁止骑行路段。采用双向通行估算，未核实门禁、开放时段和骑行单行限制。</p></article>
<article><h3>距离与接入</h3><p>用UTM 50N（EPSG:32650）米制计算真实线段长度，Dijkstra计算最短路。步行80米/分钟、骑行200米/分钟，阈值15分钟。校门和POI接入最近道路并计入连接距离，POI最大150米；直线接入未核实围墙及入口。不连通点保留为不连通，不虚构道路。整体平均时间在存在不连通时显示“-”。</p></article>
<article><h3>分类与选址</h3><p>采用餐饮、医院/诊所/药房、运动场馆、购物、文化设施五类，排除名称标记停业的记录。共有1,677个接入设施，其中文化类只有1条，可能存在明显漏采。24个候选点由校内真实道路顶点空间抽样，仅用于教学模拟，未验证土地可建设性。覆盖优先、时间优先、均衡优先按同一组校门比较。</p></article></div>
<p class="method-note">数据缺失不等于现实服务缺失。路网有28个连通分量，113个已接入POI与全部校门均不连通；不自动补路。需要宿舍人口、完整文化设施和实地通行条件后，才能作学生生活圈的正式结论。</p>
<p>均衡度为（1 − 校门服务得分的等权基尼系数）×100；五类均缺失时不计算。均衡优先目标为50%覆盖率、30%均衡度和20%当前得分最低三个校门的平均服务得分。高均衡度也可能对应共同缺乏服务，应结合覆盖率理解。</p>
<p><a href="data-report.json" target="_blank" rel="noopener">查看数据处理报告</a> · <a href="campus-boundary.geojson" download>下载校区边界</a> · 地图数据 © OpenStreetMap contributors</p><button class="button primary" id="understood">关闭</button></dialog>
'''+h[end:]
h=h.replace('<div class="metrics"','<p class="data-caveat">分析单位：5个校门（非学生人数） · 文化类POI仅1条，结果受数据完整性影响。</p><div class="metrics"')
p.write_text(h,encoding='utf-8')
