# FileKit v1.3.0 离线安装图解

[项目首页](../README.md) · [全部下载](https://github.com/rh-rx/FileKit/releases/tag/v1.3.0) · [新工具图解](v1.3.md) · [从源码构建](development.md)

**先选一种用法即可。** 如果只是要在自己电脑上处理文件，推荐下载 [FileKit-Video.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html)。约 18.3 MB，保存后用新版桌面 Chrome 或 Edge 打开。视频压缩、视频转 GIF、提取音频、格式转换和扫描 PDF 转 Word 都可以直接尝试。

## 需要下载哪些文件

| 使用场景 | 最少下载内容 | 下载量约为 |
| --- | --- | ---: |
| 只用 12 个常规图片、文件、文本和 PDF 工具 | [轻量版 HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit.html) | 1.8 MB |
| 使用视频工具、扫描 PDF 转 Word，或以上常规工具 | [免安装版 HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html) | 18.3 MB |
| 把会议录音或视频变成文字和字幕 | [免安装版 HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html) ＋ [语音识别包](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-ASR.fkpack) | 178.7 MB |
| 把文字或扫描件读成 MP3 | [免安装版 HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html) ＋ [中英朗读包](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-TTS.fkpack) | 105.1 MB |
| 同时需要转写、朗读和扫描识别 | [完整项目 ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip) | 约 276 MB |
| 给一套已部署的网页手动安装 OCR | [文档识别包](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-OCR.fkpack) | 8.9 MB |

已下载免安装版 HTML 的用户也可以分别补齐两个语音包。**不要重复下载 OCR**，免安装版内置了该组件。轻量版没有资源包入口，想使用语音、视频或 OCR 时请切换到免安装版。

这里的 1 MB 为 1,000,000 字节。安装时浏览器会保存经校验的分片，打开模型时还需要额外内存。请为下载、解压、浏览器存储和输出文件预留空间。

## 方法一　下载 HTML 和所需的资源包

1. 在能联网的设备上保存 [FileKit-Video.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html)，并按上表下载所需的 `.fkpack`。可以用 U 盘把这些文件一起复制到离线电脑。**不用解压 `.fkpack`，也不用把它改成 ZIP。**
2. 用浏览器打开 `FileKit-Video.html`。点右上角齿轮「设置」，向下找到「离线资源包」。也可直接打开需要用的工具。
3. 例如导入会议转写模型，在「语音识别包」下点「本地导入」，选 `FileKit-ASR.fkpack`。等「分片校验」完成。想朗读文字，就在「中英朗读包」下导入 `FileKit-TTS.fkpack`。
4. 「内置」表示该文件已随应用提供。「已安装」表示当前浏览器已保存资源。「本次可用」表示只有这一标签页可以使用，建议保留磁盘上的原包。

![独立 HTML 的资源管理页，语音包可以本地导入，文档识别包显示内置](screenshots/packs-local.png)

**容易选错的地方**　不要把资源包拖到首页的文件处理区。导入入口位于对应资源卡片。选择文件夹的按钮用于方法二中的完整项目。

## 方法二　把完整项目带到离线电脑

下载 [FileKit-v1.3.0.zip](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip)，完整解压后进入 `FileKit` 文件夹。打开 `FileKit-Guide.html` 可在断网时查看图文说明。只有完整项目包含下列所有产物。GitHub 仓库上方的 **Code → Download ZIP** 下载的是源码。

~~~text
FileKit/
├── FileKit-Guide.html           离线使用指南和截图
├── Start-FileKit.cmd             Windows 启动入口
├── Start-FileKit.command         macOS 启动入口
├── dist/
│   ├── FileKit-Video.html        可直接打开，内置 OCR
│   ├── FileKit.html              轻量版
│   ├── v1.3.html                 通过本机服务访问
│   ├── packs/                    三个包的 33 个 .bin 分片
│   └── THIRD_PARTY_NOTICES.txt   第三方许可
└── docs/                         截图、使用说明和示例文件
~~~

### 电脑上没有 Node.js

直接打开 `dist/FileKit-Video.html`。在「语音识别包」卡片中点「选择项目中的 packs 文件夹」，选中解压得到的整个 `dist/packs` 文件夹。需要朗读时，在「中英朗读包」中再选一次同一目录。

浏览器可能把文件夹授权写成“上传文件”。确认选择的是从完整包解压出的 `packs` 目录即可。独立 HTML 在本机读取并校验分片，禁止网络连接。没有文件夹选择功能的浏览器可使用方法一。

### 电脑上已有 Node.js

Windows 双击 `Start-FileKit.cmd`，macOS 运行 `Start-FileKit.command`。启动脚本会在找到 Node.js 时打开本机服务，否则尝试打开独立 HTML。也可以在解压出的 `FileKit` 目录手动运行以下命令，无需先执行 `npm install`。

~~~sh
npm start
~~~

使用终端输出的地址，默认是 [http://127.0.0.1:8765/v1.3.html](http://127.0.0.1:8765/v1.3.html)。保留终端窗口。端口占用时以新地址为准。此时点「安装资源包」会直接从电脑上的 `dist/packs` 读取资源，无需连接互联网。用完并保存结果后按 `Ctrl + C` 停止服务。

若系统限制双击 HTML 或启动脚本，且已安装 Python 3，也可在同一个目录执行以下命令，然后打开 [本机工具箱](http://127.0.0.1:4173/v1.3.html)。

~~~sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
~~~

## 方法三　使用部署好的网页版

打开通过 HTTPS 或本机服务提供的 FileKit，进入「设置 → 离线资源包」。

| 安装前 | 安装后 |
| --- | --- |
| ![网页版各卡片有安装资源包和本地导入两个入口](screenshots/packs-web.png) | ![安装完成后显示已安装、导出资源包和删除](screenshots/packs-installed.png) |

- 点「安装资源包」只获取这一项。资源来自部署 FileKit 的同一站点。站点未提供相应文件时，可下载下方的 `.fkpack` 后点「本地导入」。
- 安装时单个分片最大 8 MiB。中断后点「继续安装」，浏览器会复用可用且通过校验的分片。
- 需要换电脑时，在设置中点「导出资源包」，将导出的 `.fkpack` 复制给另一台电脑，使用方法一导入。
- 想腾出空间时，在要移除的卡片上点「删除 → 确认删除」。独立 HTML 中内置的 OCR 随 HTML 保存，无法单独删除。

网页页脚的「基础工具离线可用」只代表基础应用已就绪。请逐项检查需要的资源包，并在离开网络前做一次实际测试。

## 断网后如何确认可用

先下载所有正在编辑的结果。断开外网，继续使用同一浏览器和入口。使用本机服务器时保留它运行。独立 HTML 可从磁盘重新打开，已经缓存的生产版网页可重载验证。出现「本次可用」时先不要关闭当前标签页。

| 测试项目 | 在 FileKit 里操作 | 正常结果 |
| --- | --- | --- |
| 视频 | 视频转 GIF → 试用示例视频 → 生成 GIF | 可以预览并下载循环动图 |
| OCR | 扫描 PDF 转 Word → 试用示例 PDF → 开始识别 | 第 2 页出现 `FK-1307`，可以校对、下载 Word |
| ASR | 音频转文本 → 试用示例录音 → 开始转写 | 示例出现两段可编辑字幕，可以下载 SRT |
| TTS | 文字转语音 → 填入示例 → 试听首句 → 生成完整 MP3 | 可播放朗读成品，点击「下载 MP3」保存全文 |

## 下载校验与组件来源

| 发布文件 | 字节数 | 组成 |
| --- | ---: | --- |
| [FileKit-ASR.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-ASR.fkpack) | 160,417,164 | sherpa-onnx 2.0.4、SenseVoiceSmall INT8、Silero VAD |
| [FileKit-TTS.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-TTS.fkpack) | 86,827,898 | sherpa-onnx 2.0.4、Matcha、Vocos，FileKit 精简权重版 |
| [FileKit-OCR.fkpack](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-OCR.fkpack) | 8,853,879 | PDF.js、Tesseract、简中和英文识别数据、DOCX |

程序会按内置清单检查每个分片。手动验证下载内容时，请把 [SHA256SUMS.txt](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/SHA256SUMS.txt) 和目标文件放到同一文件夹，对照其中同名文件的 SHA-256。只下载一两个文件时，按下例把文件名换成自己下载的那一项即可。

Windows PowerShell

~~~powershell
Get-FileHash .\FileKit-ASR.fkpack -Algorithm SHA256
Select-String -Path .\SHA256SUMS.txt -Pattern 'FileKit-ASR.fkpack'
~~~

macOS

~~~sh
shasum -a 256 FileKit-ASR.fkpack
grep 'FileKit-ASR.fkpack' SHA256SUMS.txt
~~~

Linux

~~~sh
sha256sum -c SHA256SUMS.txt --ignore-missing
~~~

SenseVoiceSmall 由阿里巴巴集团 FunAudioLLM / FunASR 团队提供。[模型许可](../licenses/SenseVoiceSmall.md) · [组件来源和权重处理说明](../licenses/SOURCES.md) · [完整第三方声明](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/THIRD_PARTY_NOTICES.txt)

## 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 打开 HTML 看见空白或源代码 | 确认文件名为 `FileKit-Video.html`，文件已完整下载。请在浏览器中打开，避免系统预览器。遇到本地文件限制时用方法二 |
| 没有「安装资源包」 | 独立 HTML 使用「本地导入」或选择目录。若连资源卡片都没有，请确认没有打开轻量版 |
| 校验失败 | 确认卡片和文件匹配，检查下载长度和 SHA-256，重新获取 v1.3.0 对应文件。不要单独选择一个 `.bin`，也不要混用其他版本 |
| 重启后又要安装 | 浏览器、用户配置、域名、协议或端口变更后可能是新的存储空间。避免无痕模式，允许本地存储，保留资源包备份 |
| 只能「本次可用」 | 检查磁盘空间和站点存储权限。保留当前页面，先下载成品，再处理存储问题 |
| 网页下载中断或报 404 | 点击「继续安装」，或手动导入。自托管者检查 `packs/*.bin` 路径、HTTPS 和静态托管配置，避免给缺失的分片返回 HTML |
| 资源已装但视频无法转换 | 资源包用于 OCR 和语音。视频编码依赖浏览器和设备，先用新版桌面 Chrome 或 Edge 试用示例视频，检查原片编码、大小和时长 |
| 刷新后找不到草稿 | 文件和编辑稿只保存在当前会话内，关闭前要下载。清除浏览器站点数据还会删除已安装的资源包和本地偏好 |

开发者可把已经下载的 `.fkpack` 直接[导入源码项目](development.md)，再构建自托管网站。
