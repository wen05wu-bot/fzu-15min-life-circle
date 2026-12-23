const assert=require('node:assert/strict');
const M=require('./dist/model.js');
const weights=Object.fromEntries(M.types.map(t=>[t.id,t.weight]));
// Validate all-pairs distances against an independent single-source Dijkstra.
function dijkstra(source){const d=Array(M.nodes.length).fill(Infinity),done=new Set();d[source]=0;for(let step=0;step<M.nodes.length;step++){let u=-1;for(let i=0;i<d.length;i++)if(!done.has(i)&&(u===-1||d[i]<d[u]))u=i;if(u<0||!Number.isFinite(d[u]))break;done.add(u);for(const e of M.edges){const v=e.a===u?e.b:e.b===u?e.a:-1;if(v>=0)d[v]=Math.min(d[v],d[u]+e.meters);}}return d;}
for(const dorm of M.dorms){const independent=dijkstra(dorm.node);for(let j=0;j<M.nodes.length;j++){const a=independent[j],b=M.distances[dorm.node][j];assert(a===b||Math.abs(a-b)<1e-7);}}
assert.equal(M.population,12100);assert.equal(M.facilities.length,16);assert.equal(M.candidates.length,24);
assert.equal(M.normalize({}),null);assert.equal(M.personal(0,'walk',{}),null);assert.throws(()=>M.optimize('medical','walk',weights,4));
assert.equal(M.weightedGini(Array(12).fill(1)),0);assert.equal(M.weightedGini(Array(12).fill(0)),null);
for(const type of M.types){const walk=M.evaluate(type.id,'walk',weights),bike=M.evaluate(type.id,'bike',weights);assert(bike.covered>=walk.covered);assert(bike.avg<=walk.avg);const sim=M.optimize(type.id,'walk',weights,3);for(const p of Object.values(sim.plans)){assert.equal(p.points.length,3);assert.equal(new Set(p.points.map(x=>x.node)).size,3);assert(p.metrics.covered>=walk.covered);assert(p.metrics.avg<=walk.avg+1e-9);assert(p.metrics.fairness>=0&&p.metrics.fairness<=100);}}
const sim=M.optimize('medical','walk',weights,3);
console.log(JSON.stringify({verified:true,roadEdges:M.edges.length,population:M.population,baseline:sim.base,plans:Object.fromEntries(Object.entries(sim.plans).map(([k,p])=>[k,{points:p.points.map(x=>x.name),coverage:p.metrics.coverage,avg:p.metrics.avg,fairness:p.metrics.fairness}]))},null,2));
