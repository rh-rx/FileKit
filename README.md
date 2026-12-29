<p align="center"><img src="src/assets/logo.svg" alt="" width="68" height="68"></p>
<h1 align="center">FileKit · 本地文件工具箱</h1>
<p align="center">22 个工具，在浏览器里处理图片、视频、音频、PDF、文件和文本。</p>
<p align="center">
  <a href="https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html"><strong>下载免安装版</strong></a> ·
  <a href="https://github.com/rh-rx/FileKit/releases/tag/v1.3.0">v1.3.0 全部下载</a> ·
  <a href="docs/offline.md">离线安装图解</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="README.en.md">English</a>
</p>

把报名照压到 200 KB 以内、给会议录音做字幕，或把扫描件转成可编辑的 Word。把文件拖到首页，FileKit 会检查文件类型并推荐工具。处理过程留在浏览器中，原文件保持不变，结果单独下载。无需注册，也无需 API 密钥。

[![FileKit 首页，拖入文件或在六类工具中搜索](docs/screenshots/start.png)](docs/home.png)

## 第一次使用

1. **下载 [FileKit-Video.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html)**（约 18.3 MB），保存后用新版桌面 Chrome 或 Edge 打开。它包含全部 22 个工具入口，已内置扫描 PDF 转 Word 所需的组件。
2. 点「v1.3 新增 7 项」→「视频转 GIF」→「试用示例视频」。把开始和结束时间设为 1 秒和 4 秒，点「生成 GIF」。预览后下载动图。这个例子不需要任何附加包。
3. 处理自己的文件时，可以直接拖入首页，或按 `Ctrl + K`（Mac 用 `⌘ + K`）搜索工具。请在刷新或关闭页面前保存结果。

只做图片、视频、PDF、批量文件或文本处理，下载上面的 HTML 就够了。需要在一台不联网的电脑上使用全部功能，可以直接选[完整离线包](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip)。

## 按需下载离线资源

在右上角齿轮 **设置 → 离线资源包** 中找到对应卡片，点 **本地导入**，选择刚下载的 `.fkpack` 文件。保持文件原样，无需解压。看到「已安装」后即可使用。

| 想做什么 | 需要的文件 | 大小 | 什么时候下载 |
| --- | --- | ---: | --- |
| 录音、视频转文字或字幕 | [语音识别包 · ASR](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-ASR.fkpack) | 160.4 MB | 用「音频转文本」时 |
| 将中文或中英混排的稿件读成 MP3 | [中英朗读包 · TTS](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-TTS.fkpack) | 86.8 MB | 用「文字转语音」时 |
| 扫描 PDF 转可编辑 DOCX | [文档识别包 · OCR](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-OCR.fkpack) | 8.9 MB | 网页版可手动导入，免安装版已内置 |

**拿到完整 ZIP 后，三个包都不用另下。** 解压后运行本机服务，按需点「安装资源包」。如果直接打开 `dist/FileKit-Video.html`，在两个语音工具里分别点「选择项目中的 packs 文件夹」，两次均选 `dist/packs`。详见[安装截图、断网测试和常见问题](docs/offline.md)。

## 22 个工具能做什么

| 分类 | 工具 | 示例 |
| --- | --- | --- |
| 图片 · 5 | 图片压缩、格式转换、调整尺寸、清除图片信息、证件照制作 | [检查报名照的像素、格式和大小](docs/check.png) |
| 视频 · 7 | 视频截封面、视频去声音、快速截取视频、视频指定大小压缩、视频转 GIF、提取音频、视频格式转换 | [将示例片压到 0.3 MB 以内](docs/screenshots/video-compress.png) |
| 音频 · 2 | 音频转文本、文字转语音 | [校对字幕](docs/screenshots/transcribe.png) · [导出 MP3](docs/screenshots/tts.png) |
| PDF · 4 | 图片转 PDF、PDF 合并、PDF 拆分、扫描 PDF 转 Word | [对照扫描原件编辑正文](docs/ocr.png) |
| 文件 · 2 | 批量重命名、重复文件检测 | 先预览新文件名，按文件内容找出重复项 |
| 文本 · 2 | 文本整理、文本对比 | 清理重复行，查看两段文字的逐行差异 |

还可以把裁剪、压缩、清理拍摄信息和重命名串成工作流。导入[示例配置](docs/example-workflow.json)后，放入[示例照片](docs/sample-photo.png)，即可得到按序号命名的 JPG。[查看工作流截图](docs/screenshots/workflow.png)

## 操作截图

### 把录音变成字幕

选「音频转文本」→「试用示例录音」→「开始转写」。点时间戳回听，改正人名、数字和时间，然后导出 TXT、SRT 或 VTT。单次可选最多 30 分钟。

![两段示例录音的校对页面，可回听、修改时间、拆分和导出字幕](docs/screenshots/transcribe.png)

### 从扫描件得到可编辑的 Word

选「扫描 PDF 转 Word」→「试用示例 PDF」→「开始识别」。切到第 2 页，对照原件核对编号和金额，点「下载 Word」。输出为可编辑的 DOCX。复杂表格、手写字和排版需要人工复核。

![扫描 PDF 的第 2 页，左侧查看原件，右侧校对文字](docs/ocr.png)

[七个新工具逐项图解](docs/v1.3.md) · [报名照、视频截取与批量操作](docs/guide.md) · [下载 9 份成品示例](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-examples.zip)

## 其他下载方式

| 文件 | 适合谁 | 打开方式 |
| --- | --- | --- |
| [完整版 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip) | 想一次带走所有工具、模型和源码 | 全部解压后打开 `FileKit-Guide.html` 查看图解。Windows 双击 `Start-FileKit.cmd`，macOS 使用 `Start-FileKit.command`，也可直接打开 `dist/FileKit-Video.html` |
| [轻量版 HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit.html) | 只用图片、常规 PDF、文件和文本工具 | 约 1.8 MB，双击可用，含 12 个工具，不支持视频、语音或 OCR |
| [静态网站 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-web.zip) | 想自行托管网页版 | 完整解压到 HTTPS 站点，保留目录结构，入口为 `index.html` |
| [源码 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-source.zip) | 想修改或构建项目 | 和 GitHub 的 **Code → Download ZIP** 一样，需要先安装依赖和构建 |

[发布说明](docs/release-v1.3.0.md) · [所有发布文件](https://github.com/rh-rx/FileKit/releases/tag/v1.3.0) · [SHA-256 校验清单](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/SHA256SUMS.txt) · [第三方许可声明](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/THIRD_PARTY_NOTICES.txt)

## 离线、隐私与兼容性

- 独立 HTML 禁止网络连接。网页版会从当前站点加载应用和所选资源包。FileKit 没有接收用户文件的接口，也没有接入外部统计。
- 浏览器可以保存偏好、收藏、工作流、照片模板和已安装的资源包。原件、校对稿和任务记录只在当前标签页内保留。清除站点数据会移除已安装的包。
- 视频处理依赖本机编解码能力。常规桌面环境的媒体上限为 160 MiB，移动或低内存设备为 48 MiB。OCR、转写和朗读效果与素材有关，请核对重要内容。

## 从源码启动

推荐 Node.js 22.12+ 或 24 LTS。只调试基础工具时可以跳过语音模型下载。

~~~sh
git clone https://github.com/rh-rx/FileKit.git
cd FileKit
npm ci
npm run dev
~~~

生产构建运行 `npm run build:full`，再运行 `npm start`。直接下载的完整离线包可跳过安装和构建。[开发、测试和部署说明](docs/development.md) · [模型来源与组件许可](licenses/SOURCES.md)

FileKit 自有代码暂未指定开源许可证。第三方库、模型和数据各自适用其许可条款。
