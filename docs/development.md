# 构建、测试和部署 FileKit

[项目首页](../README.md) · [离线资源安装](offline.md) · [七个新工具图解](v1.3.md) · [常规工具使用](guide.md)

普通用户可直接[下载免安装版](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html)。以下操作面向修改源码或自行部署的开发者。Git 仓库只保存源码、模型清单、说明和测试素材。完整项目包中另有已经构建的 `dist/`。

## 本地开发

推荐 Node.js 22.12+ 或 24 LTS，使用 npm 和项目锁文件。

~~~sh
npm ci
npm run packs
npm run dev
~~~

首次从 Git 准备语音资源时，需要可用的 `curl`、支持 bzip2 的 `tar` 和 GitHub Releases 访问权限。`npm run packs` 按固定版本和 SHA-256 校验上游资源。完整包重建时优先复用 `dist/packs`。只调试基础工具可略过语音包下载，缺少的模型也可在应用内导入。

### 已经下载了 .fkpack

联网环境可从[发布页](https://github.com/rh-rx/FileKit/releases/tag/v1.3.0)按需下载。把所需的文件复制到开发电脑，传入本地路径，支持一次处理一个或多个包。以下示例假设文件放在项目上一级目录。

~~~sh
npm run packs:import -- ../FileKit-ASR.fkpack ../FileKit-TTS.fkpack ../FileKit-OCR.fkpack
~~~

导入脚本只依赖 Node.js。它先核对每个文件的长度与全部分片的 SHA-256，通过后才把这一包写入 `public/packs/`。三个包合计 33 个分片。此命令不会改变模型清单，也不会替用户浏览器安装。三个包都导入后，`npm run build:full` 可直接复用这些资源。只需要部分功能时，执行 `npm run build` 即可，缺少的语音包仍可在浏览器中手动导入。

导入离线包解决的是模型和 OCR 资源。首次构建还需用 `npm ci` 安装锁定依赖，断网构建要提前准备完整的 npm 缓存或已经装好的依赖。仅运行完整离线 ZIP 无需这些开发依赖。

### 调试和测试

打开终端显示的开发地址，通常为 [http://localhost:5173](http://localhost:5173)。开发模式不注册离线缓存。

~~~sh
npm run check
npm test
npm run build:full
npm run preview
~~~

预览生产构建时打开 [http://localhost:4173](http://localhost:4173)。网址以终端输出为准。直接在文件管理器中使用时，请打开 `dist/FileKit-Video.html`，源码根目录的 `index.html` 需要 Vite。

~~~sh
npx playwright install chromium
npm run test:e2e
~~~

先执行 `npm run build:full`。端到端测试会在本机 4173 端口启动或复用预览服务。如已安装 Chromium，可设置环境变量 `CHROMIUM_PATH` 指向浏览器可执行文件，跳过下载步骤。测试包含真实下载回读、压缩字节上限、EXIF、PDF 页序、ZIP、文件夹、批量队列、断网重载、独立 HTML 和多种视口宽度。

可选运行 `npm run test:quality`，用项目自带的 30 页合成扫描件和 30 段中英文稿进行离线复测。测试结果保存在 `test-results/quality/`。请先运行端到端测试，再运行质量复测，避免清理同一输出目录。

运行 `npm run screenshots` 可用内置示例在本地重新生成项目首页、工具操作和资源包安装截图。浏览器需可以显示简体中文。视频测试使用仓库内的合成样片。若已安装 FFmpeg 和 ffprobe，会额外解码下载结果并核对音画同步。详见 [v1.2 视频验收](v1.2.md) 和 [v1.3 新增功能验收](v1.3.md)。

## 打包和部署

运行 `npm run release` 完成类型检查、构建、单元测试和 ZIP 回读校验，完整包、源码包、静态网站包、独立 HTML、三份 `.fkpack` 及校验清单保存在 `release/`。完整包根目录的 `FileKit-Guide.html` 使用同一份说明截图。发布页另附的九份示例成品来自实际测试输出，与自动打包的程序文件分开维护。发布前建议另行运行端到端测试。用 `sha256sum -c SHA256SUMS.txt` 可在该目录核对交付文件。

GitHub Pages 可使用独立发布分支。将网站包内的文件放到该分支根目录，在仓库的 **Settings → Pages** 选择该分支和 **/ (root)**。也可以把 `dist/` 作为静态托管服务的发布目录。请保留资源路径及第三方许可声明。网页版的离线缓存需要 HTTPS 或 localhost，独立 HTML 本身无需服务端。

## 项目结构

~~~text
src/
  assets/                品牌图标与首页插图
  components/            首页、工作区、参数表单、结果和工作流
  core/                  图片、PDF、文本、文件、队列线程和配置校验
  App.vue                页面路由、拖放、粘贴和工具推荐
  state.ts               偏好、本机模板与本次会话记录
  drafts.ts              仅限当前标签页的内存草稿
  core/inspection.ts     文件头、元数据与最终条件校验
  core/recommend.ts      文件分组与可执行操作排序
  core/video/            轨道解析、选区计算、分块封装、复核与浏览器媒体控制
  components/studio/     媒体工作区、转写校对、扫描页编辑与语音合成
  core/studio/           目标大小、音视频编解码、GIF、成品复核
  core/document/         扫描识别、页序与 DOCX 输出
  core/speech/           本机语音引擎、字幕、朗读与发音处理
  core/packs/            模型清单、校验、安装、缓存和删除
  useVideoPlayer.ts      预览、定位和区间播放
  useQueue.ts            批量任务状态与下载
scripts/
  offline.mjs            生成单文件版、PWA 和第三方许可清单
  sw.js                  仅缓存应用资源
  start.mjs              零依赖回环服务器
  packs.mjs              准备并校验模型与文档识别组件
  import-packs.mjs       校验并导入下载的 .fkpack
  export-packs.mjs       将分片组装为便携资源包
  screenshots.mjs        生成基础工具截图
  guide-screenshots.mjs  生成资源安装和新功能图解截图
  manual.mjs             生成完整项目包的离线图文指南
  release.mjs            生成可分发的压缩包与校验值
  sample-video.mjs       重新绘制并编码示例短片
  video-fixtures.mjs     生成方向、时间戳、音轨等测试样片
tests/                   Vitest 单元测试与 Playwright 端到端测试
docs/                    截图、验收记录、示例短片和工作流
~~~

技术栈为 Vue 3、TypeScript、Vite、Web Workers、Canvas、Mediabunny、pdf-lib、fflate、diff、WebCodecs、sherpa-onnx、PDF.js、Tesseract.js 和 docx。字体与图标使用 Inter 与 Lucide。第三方许可随构建写入 `dist/THIRD_PARTY_NOTICES.txt` 和独立 HTML。Mediabunny 1.66.8 按 MPL-2.0 分发，原始源码可在[官方 npm 源码包](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz)的 `src/` 下获取。FileKit 自有代码尚未指定开源许可证。
