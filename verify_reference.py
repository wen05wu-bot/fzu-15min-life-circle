# 用 NetworkX 计算距离对照值。修改路网后，可从项目根目录运行复核。
import json,networkx as nx
from pathlib import Path
s=Path('dist/fzu-data.js').read_text(encoding='utf-8');d=json.loads(s[len('window.FZU_DATA='):-1]);refs=[]
for mode in ['walk','bike']:
 G=nx.Graph();G.add_nodes_from(range(len(d['nodes'])))
 for e in d['edges']:
  if mode=='bike' and not e['bike']:continue
  a,b=e['a'],e['b']
  if not G.has_edge(a,b) or G[a][b]['weight']>e['meters']:G.add_edge(a,b,weight=e['meters'])
 for g in d['dorms']:
  ds=nx.single_source_dijkstra_path_length(G,g['node']);targets=[f['node'] for f in d['facilities'][::10]]+[p['node'] for p in d['candidates']]+[x['node'] for x in d['dorms']]
  refs.append(dict(origin=g['node'],mode=mode,distances={n:ds.get(n) for n in targets}))
Path('fzu-distance-reference.json').write_text(json.dumps(refs),encoding='utf-8')
