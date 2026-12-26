const fs=require('fs'),vm=require('vm'),assert=require('assert');
global.window=global;vm.runInThisContext(fs.readFileSync('dist/fzu-data.js','utf8'));
const M=require('./dist/model.js');
assert.equal(M.dorms.length,69);assert.equal(M.population,69);assert.equal(M.facilities.length,1674);
assert.equal(M.data.meta.populationAvailable,false);
for(const e of M.edges){assert(e.meters>=0);assert(M.nodes[e.a]&&M.nodes[e.b]);}
const w=Object.fromEntries(M.types.map(t=>[t.id,t.weight]));
for(const mode of ['walk','bike'])for(const t of M.types){const result=M.evaluate(t.id,mode,w);assert(result.coverage>=0&&result.coverage<=100);assert(result.covered<=69);}
const base=M.evaluate('medical','walk',w);const sim=M.optimize('medical','walk',w,3);
assert(sim.plans.coverage.metrics.coverage>=base.coverage);assert(sim.combinations>0);
// Validate a direct edge, and that cycling exclusions cannot shorten geometric distances.
for(const d of M.dorms){const walk=M.distancesFrom(d.node),bike=M.distancesFrom(d.node,'bike');assert.equal(walk[d.node],0);for(let n=0;n<M.nodes.length;n++)assert(bike[n]+1e-7>=walk[n]);}
const ref=JSON.parse(fs.readFileSync('fzu-distance-reference.json','utf8'));
for(const row of ref)for(const [n,expected] of Object.entries(row.distances)){const got=M.distance(row.origin,Number(n),row.mode);assert(expected===null?!Number.isFinite(got):Math.abs(got-expected)<.01);}
console.log(JSON.stringify({passed:true,originCount:M.dorms.length,facilities:M.facilities.length,baseline:base,simulation:sim.plans.coverage.metrics,independentDistanceChecks:ref.reduce((n,r)=>n+Object.keys(r.distances).length,0)},null,2));
