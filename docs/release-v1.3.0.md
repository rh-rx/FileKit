FileKit 在本机浏览器里提供 22 个文件工具。把照片压到报名要求、给会议录音做字幕，或从扫描件生成可编辑的 Word。原文件保持不变，处理结果单独下载，无需账号和 API 密钥。

## 推荐下载

- **[免安装版 · FileKit-Video.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html)**（18.3 MB）。保存后用桌面 Chrome 或 Edge 打开。包含 22 个工具入口，已内置 OCR，两个语音功能按需安装。
- **[完整离线包 · FileKit-v1.3.0.zip](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip)**。一次下载应用、源码和三种资源。完整解压后打开 `FileKit-Guide.html` 看图解，或打开 `dist/FileKit-Video.html` 直接使用。
- [轻量版 · FileKit.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit.html)（1.8 MB）。包含 12 个常规图片、文件、PDF 和文本工具。

## 可选离线资源

| 下载文件 | 大小 | 用途 |
| --- | ---: | --- |
| [FileKit-ASR.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-ASR.fkpack) | 160.4 MB | 录音和视频转文字、TXT、SRT 或 VTT |
| [FileKit-TTS.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-TTS.fkpack) | 86.8 MB | 将中文或中英混排文本朗读并导出 MP3 |
| [FileKit-OCR.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-OCR.fkpack) | 8.9 MB | 网页版识别扫描 PDF 并导出 DOCX，免安装版已内置 |

点右上角齿轮，进入「设置 → 离线资源包」，在对应卡片点击「本地导入」，选择下载的 `.fkpack`，无需解压。已下载完整离线包时无需重复下载模型。打开独立 HTML 后，在需要的语音卡片上选择整个 `dist/packs` 文件夹即可。

[离线安装图解](https://github.com/rh-rx/FileKit/blob/v1.3.0/docs/offline.md) · [常规工具与批量处理](https://github.com/rh-rx/FileKit/blob/v1.3.0/docs/guide.md) · [English](https://github.com/rh-rx/FileKit/blob/v1.3.0/README.en.md)

## v1.3 新增七项工具

1. 视频指定大小压缩，按成品字节数判断是否达标。
2. 视频转 GIF，支持选择时间、宽度、帧率和颜色数。
3. 提取音频，可选音轨，导出 MP3、WAV 或兼容的 M4A。
4. 视频格式转换，常见 MP4、MOV、WebM 可按设备能力转为 MP4 或 WebM。
5. 音频转文本，支持逐句回听、校对和字幕时间编辑。
6. 扫描 PDF 转 Word，支持简中、英文、文字层与简单表格。
7. 文字转语音，支持中英混读、语速调整、试听和整篇 MP3 导出。

[逐项操作截图和已知限制](https://github.com/rh-rx/FileKit/blob/v1.3.0/docs/v1.3.md) · [9 份成品示例](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-examples.zip)

请在刷新或关闭页面前保存结果。视频处理依赖设备编解码能力。识别和合成结果中的姓名、金额、编号等内容，请对照原件复核。

## 开发与校验

[静态站点 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-web.zip) · [源码 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-source.zip) · [构建与自托管](https://github.com/rh-rx/FileKit/blob/v1.3.0/docs/development.md) · [SHA-256 清单](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/SHA256SUMS.txt) · [第三方许可](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/THIRD_PARTY_NOTICES.txt)

GitHub 自动生成的 Source code 压缩包只含源码。需要双击启动时请选择上方免安装版或完整离线包。
