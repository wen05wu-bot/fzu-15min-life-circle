# 福大 15 分钟生活圈 WebUI

Vue 3 和 Vite 前端。启动方式、端口和接口说明见 [项目 README](../README.md)。

- `npm ci` 安装锁定版本的依赖。
- `npm run dev` 启动开发服务器。
- `npm run build` 生成静态产物。
- `npm run lint` 检查源码。
- `npm run test:unit -- --run` 验证 API 数据转换和旧会合分享链接。

前端读取 FastAPI 的校园数据和分析结果。地图模块负责 Canvas/SVG 渲染、最短路回溯和动画。
