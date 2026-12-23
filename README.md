# 福州大学旗山校区 15 分钟生活圈

这是线上第 33 版的注释源码包，基于提交 `214579cdac214c98e2b530f5ad3a7bb730e963a8`。页面、业务脚本、样式和 GIS 运行数据都随包提供。

[查看已上线网站](https://campus-life-lab-oct11.wu05wen.chatgpt.site/)

## 本地运行

1. 解压 ZIP，在含有 `dist` 的目录打开终端。
2. 安装了 Python 3 的电脑可用以下命令启动本地静态服务。

   ```shell
   python -m http.server 8000 --bind 127.0.0.1 --directory dist
   ```

   如果系统把 Python 3 命名为 `python3`，将命令中的 `python` 改为 `python3`。
3. 浏览器打开 [http://127.0.0.1:8000/](http://127.0.0.1:8000/)。退出时在终端按 Ctrl+C。

也可以通过任意静态服务器托管 `dist/` 目录。该目录已包含页面使用的按钮组件、图标与数据，普通运行不需要 npm 安装、地图服务密钥或联网底图。业务计算在浏览器内完成。

## 从哪里读代码

| 文件 | 职责 |
| --- | --- |
| `dist/index.html` | 页面入口、导航、生活圈设置、地图、指标、选址表单、方案对比和数据说明弹窗。 |
| `dist/layout.js` | 按布局移动和组合已有控件，保留与业务逻辑连接的元素 ID。 |
| `dist/app.js` | 管理页面状态与交互，处理楼栋搜索、需求权重、地图 SVG、图层、缩放、主题与 CSV 导出。 |
| `dist/model.js` | 建立双向邻接图，以最小堆实现 Dijkstra 和距离缓存，计算最近设施、覆盖率、时间与均衡度，枚举选址组合。 |
| `dist/process.js` | 读取选址模型返回的 `trace`，显示候选点、回放进度、散点、排序与胜出依据。 |
| `dist/workbench.css`、`dist/immersive.css` | 工作台与全屏地图布局，包含移动端样式。 |
| `dist/process.css` | 选址过程弹窗与回放视图。 |
| `dist/approved-design.css`、`dist/interface-polish.css` | 当前配色、字体、深色主题和面板、工具条的细节。后者最后加载。 |
| `dist/fzu-data.js`、`dist/building-catalog.js` | 预处理后的路网节点和边、设施、出发点、候选点、底图数据和楼栋索引。 |
| `dist/*.geojson`、`dist/data-report.json` | 可在 GIS 中打开的校界、设施和楼栋参考点，以及数据来源与统计。 |
| `dist/fluent.js`、`dist/icons.js`、`dist/TABLER-LICENSE.txt` | 已生成的 Fluent 与 Tabler 资源和授予许可的文本。 |
| `fluent-entry.js`、`build.mjs` | Fluent 组件注册与主题同步，以及第三方前端资源的构建入口。 |

读算法时，可从 `app.js` 的 `update` 和 `drawMap` 入手，找到 `model.js` 的 `distancesFrom`、`nearest`、`evaluate` 和 `optimize`，最后看 `process.js` 如何将 `trace` 对应到页面。

## 计算口径

- 数据包含 64 栋楼、5 个校门、1,677 个现有设施和 24 个校内候选点。69 个出发点等权统计。楼栋坐标为导览图近似配准后的参考位置。
- 输入坐标采用 WGS84，距离计算采用 UTM 50N（EPSG:32650）。步行按 80 米/分钟、骑行按 200 米/分钟。地图按最短路距离和剩余预算绘制 15 分钟内可走的道路片段。
- 单类覆盖看能否在 15 分钟内到达至少一个同类设施。个性化覆盖要求所有正权重类别均可达。单个起点的个人指数是可达类别的归一化权重之和。
- 均衡度根据不同出发点的连续服务得分计算基尼系数，再换算为 0–100 的分数。存在不连通点时，完整平均时间显示为缺失值。
- 模型枚举指定数量的候选组合，并按三套优先顺序分别确定最优组。覆盖优先先最大化覆盖点数。时间优先先减少不连通点，再缩短可达点总时间。公平优先先减少不连通点，再缩短最远可达时间。

## 修改和验证

日常直接编辑 `dist/` 中的 HTML、CSS 和业务 JavaScript。数据及第三方生成文件保留原有格式，业务脚本附有中文注释。

在项目根目录用 Node.js 执行回归验证，两条命令可直接使用包内文件。

```shell
node verify-fzu.cjs
node verify-optimization.cjs
```

第一条检查数据规模、步行与骑行距离约束，以及与预存参考值的距离对照。第二条逐组复核四组参数下三种目标的选址结果。

如需重建按钮和图标资源，先运行 `npm ci`，再运行 `npm run build`。依赖版本由 `package-lock.json` 固定，项目使用的现成运行资源已经放在 `dist/`。

## GIS 脚本和历史资料

根目录 Python 脚本记录了投影、道路接入、楼栋配准、周边补充和参考距离校验等处理阶段。下表帮助定位对应方法。

| 文件 | 处理阶段 |
| --- | --- |
| `prepare_fzu.py` | 投影、道路与 POI 筛选、接入点处理、基础路网及候选点生成。 |
| `add_residential_origins.py`、`complete_guide_positions.py`、`complete_building_catalog.py` | 楼栋参考位置、导览图补全及楼栋索引。 |
| `add_surroundings.py`、`extend_northeast.py`、`connect_northeast.py` | 校外背景标注、东北侧道路补充和路网接续。 |
| `verify_reference.py` | 用 NetworkX 重新生成距离参考文件。 |
| `archive/` | 早期版本的迁移脚本、设计记录和当时的验证文件。 |

部分 GIS 脚本引用原电脑的数据目录、导览图定位记录或历史版本快照。包内提供成品站点使用的处理后数据，原始输入和历史快照需另行准备。日常运行和上面的 Node.js 回归均使用随包数据。研究数据来源和处理说明可查阅根目录的《福州大学数据说明.md》与 `dist/data-report.json`。地图数据 © OpenStreetMap contributors。
