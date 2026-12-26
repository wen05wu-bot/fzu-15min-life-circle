# 福州大学旗山校区 15 分钟生活圈

基于校园路网、楼栋、校门和设施数据，支持生活圈总览、个人可达范围、多人会合推荐、设施选址和方案对比。运行所需的地图和数据都包含在当前目录。

## 本地开发

需要 Python 3.10 或更高版本，以及 Node.js 22.18+（22.x）或 24.12+。以下命令从本项目根目录执行。

打开第一个 PowerShell 窗口启动 FastAPI：

```powershell
Set-Location Server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

打开第二个 PowerShell 窗口启动 Vue：

```powershell
Set-Location WebUI
npm ci
npm run dev
```

- 页面入口 [http://localhost:5173](http://localhost:5173/)
- API 文档 [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- 健康检查 [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

Vite 将 `/api` 和 `/data` 转发到 8000 端口。若修改后端端口，同步修改 `WebUI/vite.config.js`。

## 构建与运行

在 `WebUI` 中运行 `npm ci` 和 `npm run build`，生成 `dist`。安装后端依赖后，在 `Server` 中启动 `python -m uvicorn main:app --host 127.0.0.1 --port 8000`。FastAPI 会在 [http://127.0.0.1:8000](http://127.0.0.1:8000/) 提供构建后的页面及 API。若服务已经启动，构建完成后需要重启一次以挂载静态页面。

外部部署时，将 `Server` 和 `WebUI/dist` 按相对位置一起部署并使用可访问的域名。个人生活圈和会合方案的分享链接保持原有 hash 格式。

## 目录

- `WebUI/src/App.vue` 管理页面、主题、分析参数、分享链接和请求状态。
- `WebUI/src/components/` 实现地图工作台、多人会合、方案对比和选址回放。
- `WebUI/src/lib/` 提供地图绘制、会合路线动画、报告导出和分享卡片。
- `Server/campus.py` 实现 Dijkstra 最短路、覆盖率、加权均衡度和候选组合枚举。
- `Server/meeting.py` 按地点类型、范围、成员时间和出行方式筛选会合地点。
- `Server/data/` 包含版本内置的校园路网、校区边界、楼栋坐标和数据报告。

## 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/health` | 检查服务是否运行 |
| GET | `/api/catalog` | 读取类别、速度、会合目的和策略 |
| GET | `/api/geometry` | 读取路网节点和边、地物、设施与候选点 |
| POST | `/api/analysis` | 计算生活圈指标与选定起点到各节点的距离 |
| POST | `/api/simulation` | 枚举新增点组合并返回三种方案及回放记录 |
| POST | `/api/meeting` | 返回会合地点排序、组内时间、路线所需距离和帕累托前沿 |

服务器用 `null` 表示不可达距离或无法计算的指标。路网距离为米，出行时间为分钟。覆盖统计按 64 栋楼和 5 个校门等权计算，数据来源、配准方式和限制可在页面「数据与方法」中查看。

## 筛选与分享

- 总览、个人和选址共用时限与设施范围。`minutes` 允许 5、10、15、20，默认 15。`scope` 使用 `all` 或 `in`，只限制设施位置。`medical` 使用 `all`、`clinic` 或 `pharmacy`。选址方案返回 `newCovered` 和逐起点时间。
- 文化类只收录图书馆与大梦书屋。图书馆使用东侧环路参考点，入口未实测。个人起点编号 69，设施编号 1677，多人起点编号 2677。69 个等权统计起点保持不变。移除动物医疗后设施编号有空缺，请按 ID 查找。
- 个人查询返回 `personalScore`。已缓存同一起点和出行方式的距离时，可在个人分析请求或会合成员中传入 `includeDistances: false`。切换出发点或出行方式后需要重新获取距离。
- 会合草稿与选址参数在应用内切页时保留。个人分享支持离线结果，会合邀请默认匿名。本地预览中，兼容链接指向项目公开页。图书馆等尚未上线的设置请用离线结果或图片分享。
- 前端测试在 `WebUI` 运行 `npm run test:unit -- --run`。安装后端依赖后，在 `Server` 运行 `python -m unittest test_campus`。
