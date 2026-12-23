# 导入 Gemini

## Gemini 网页版

1. 先解压配套 ZIP，或在文件选择窗口中定位到本项目文件夹。
2. 打开 Gemini 对话，选择附件菜单里的“导入代码”或“上传文件夹”，选择本项目文件夹。
3. 发送下方的项目阅读提示。Gemini CLI 在项目根目录运行时会自动读取 `GEMINI.md`。

Google 当前说明支持上传一个代码文件夹，限制为最多 5,000 个文件、合计 100 MB。此项目包约 58 个文件。完整 ZIP 适合传输或备份。若 Gemini 当前界面不接受 ZIP 文件夹附件，请先解压，再选“导入代码”上传目录。

## 建议的首次提问

> 请先读取项目根目录 GEMINI.md 和 README.md，再查看 dist/index.html、dist/app.js、dist/model.js 与 dist/process.js。用中文说明网站功能、代码调用关系、Dijkstra 最短路和三种选址目标的计算过程。引用具体文件和函数名，并指出哪些 GIS 脚本依赖包外的原始输入。

## Gemini CLI

将项目 ZIP 解压到本地。在项目目录启动 Gemini CLI：

```sh
cd 福州大学旗山校区15分钟生活圈_Gemini项目
gemini
```

`GEMINI.md` 会作为项目上下文载入。可在 Gemini CLI 中执行 `/memory show` 检查已载入的说明。
