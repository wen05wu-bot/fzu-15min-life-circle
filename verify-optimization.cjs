const assert=require('node:assert/strict');
global.window=global;require('./dist/fzu-data.js');const M=require('./dist/model.js');
const results=[];
for(const [type,mode,count] of [['medical','walk',3],['culture','walk',3],['culture','bike',2],['food','walk',1]]){
 const weights=Object.fromEntries(M.types.map(t=>[t.id,t.id===type?100:0]));
 const sim=M.optimize(type,mode,weights,count),ds=M.dorms.map(d=>M.distancesFrom(d.node,mode));
 const baseline=ds.map(d=>Math.min(...M.facilities.filter(f=>f.type===type).map(f=>d[f.node]/M.speed(mode))));
 const eligible=M.candidates.filter(c=>!M.facilities.some(f=>f.type===type&&f.node===c.node)&&ds.some(d=>Number.isFinite(d[c.node])));
 const metrics=points=>{
  const times=ds.map((d,i)=>Math.min(baseline[i],...points.map(c=>d[c.node]/M.speed(mode))));
  const scores=times.map(t=>1/(1+t/15)).sort((a,b)=>a-b),sum=scores.reduce((a,b)=>a+b,0),n=scores.length;
  // Independent sorted-rank Gini identity; production uses all pairwise differences.
  const gini=sum?scores.reduce((s,v,i)=>s+(2*(i+1)-n-1)*v,0)/(n*sum):null;
  return {times,covered:times.filter(t=>t<=15).length,avg:times.reduce((a,b)=>a+b,0)/n,max:Math.max(...times),fair:gini===null?0:(1-gini)*100,oldUnservedTime:times.reduce((s,t,i)=>s+(baseline[i]>15?t:0),0)};
 };
 let visited=0;
 const target=Object.fromEntries(Object.entries(sim.plans).map(([k,p])=>[k,metrics(p.points)]));
 function visit(start,chosen){
  if(chosen.length<count){for(let i=start;i<=eligible.length-count+chosen.length;i++)visit(i+1,[...chosen,eligible[i]]);return;}
  visited++;const m=metrics(chosen),a=target.coverage,b=target.time,c=target.fair,eps=1e-8;
  assert(m.covered<=a.covered);
  if(!sim.plans.coverage.noNeed&&m.covered===a.covered){assert(m.oldUnservedTime>=a.oldUnservedTime-eps);if(Math.abs(m.oldUnservedTime-a.oldUnservedTime)<eps)assert(m.avg>=a.avg-eps);}
  assert(m.avg>=b.avg-eps);
  assert(m.max>=c.max-eps);
  if(Math.abs(m.max-c.max)<eps)assert(m.fair<=c.fair+eps);
 }
 visit(0,[]);assert.equal(visited,sim.combinations);
 for(const [key,p] of Object.entries(sim.plans)){const m=target[key];assert.equal(p.metrics.covered,m.covered);assert(Math.abs(p.metrics.avg-m.avg)<1e-8);assert(Math.abs(p.metrics.fairness-m.fair)<1e-8);assert.equal(new Set(p.points.map(c=>c.node)).size,p.noNeed?0:count);if(p.noNeed){assert.equal(key,'coverage');assert.equal(p.metrics.covered,M.population);assert.deepEqual(p.metrics.times,baseline);}}
 results.push({type,mode,count,combinations:visited,plans:Object.fromEntries(Object.entries(sim.plans).map(([k,p])=>[k,{ids:p.points.map(c=>c.id),covered:p.metrics.covered,avg:p.metrics.avg,max:p.metrics.maxTime,fair:p.metrics.fairness}]))});
}
console.log(JSON.stringify({passed:true,results},null,2));
