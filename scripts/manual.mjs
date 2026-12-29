// Generate an offline, script-free guide for the full ZIP and the local distribution folder.
// Both variants use the real screenshots checked into docs/. No external assets are loaded.
import { readFile } from 'node:fs/promises'

const examples = [
  [
    '压缩到指定大小',
    '视频',
    'screenshots/video-compress.png',
    '在「视频指定大小压缩」中试用示例视频，把上限改成 0.3 MB，点「开始压缩」。确认出现「已达标」，再下载 MP4。若超限，试着降低分辨率或缩短片段。',
  ],
  [
    '截取 3 秒做成动图',
    'GIF',
    'gif.png',
    '打开「视频转 GIF」并载入示例。将时间设为 1 至 4 秒、宽度设为 320 像素、帧率设为 10 fps，点击「生成 GIF」。动图不包含声音。',
  ],
  [
    '导出视频里的声音',
    '音轨',
    'screenshots/extract.png',
    '在「提取音频」中选好音轨并试听，设置起止时间，选择 MP3 或 WAV。完整且兼容的 AAC 音轨也可直接保存为 M4A。需要字幕时选择「直接转写原始音轨」。',
  ],
  [
    '转换视频格式',
    '转码',
    'screenshots/video-convert.png',
    '在「视频格式转换」中试用 MP4 样片，切换到 WebM，查看编码提示后点「开始转换」。检查方向、声音和时长再保存。本机浏览器决定可用的编码格式。',
  ],
  [
    '把会议录音变成字幕',
    'ASR',
    'screenshots/transcribe.png',
    '装好语音识别包，打开「音频转文本」，点击「试用示例录音」和「开始转写」。点时间戳回听，核对第二段金额。可下载 TXT、SRT 或 VTT。一次最多选择 30 分钟。',
  ],
  [
    '把扫描件转成可编辑 Word',
    'OCR',
    'ocr.png',
    '选择「扫描 PDF 转 Word」并试用示例 PDF。点击「开始识别」，切到第 2 页核对编号 FK-1307 和金额。改好文字后点击「下载 Word」。复杂表格、手写字和排版需要人工检查。',
  ],
  [
    '把文字读成 MP3',
    'TTS',
    'screenshots/tts.png',
    '安装中英朗读包，进入「文字转语音」，点「填入示例」。展开「查看实际读法」核对编号，试听首句并调整语速。选择「生成完整 MP3」，从朗读成品区下载全文。',
  ],
  [
    '制作一张报名照',
    '图片',
    'check.png',
    '选择「报名照助手」和「使用示例照片试一试」。参照实际要求调整取景、像素、格式和大小。开始处理后检查成品，人工确认背景、面部比例和可见信息。',
  ],
  [
    '批量处理并编号',
    '工作流',
    'screenshots/workflow.png',
    '在「工作流」中点「导入 JSON」。选择本指南提供的示例配置，导入示例照片并开始处理。结果为 413 × 579 像素的 JPG，文件名按“报名照-001”递增。',
  ],
  [
    '按关键帧截取视频',
    '视频',
    'video.png',
    '进入「快速截取视频」，使用内置样片。输入 1.3 至 5.2 秒，再核对实际导出区间。此样例可以得到第 2 至第 5 秒的片段。确认后导出，原片保留。',
  ],
]
const packs = [
  ['ASR', '语音识别包', '160.4 MB', '把录音或视频转成文字和字幕。'],
  ['TTS', '中英朗读包', '86.8 MB', '将普通话或中英混排的文字读成 MP3。'],
  ['OCR', '文档识别包', '8.9 MB', '扫描 PDF 转 Word，免安装版已内置。'],
]

export async function manual({ version, kit = false }) {
  const root = kit ? 'FileKit/' : ''
  const app = kit ? 'release/' : 'dist/'
  const docs = root + 'docs/'
  const prefix = 'FileKit-v' + version
  const appFile = app + 'FileKit-Video.html'
  const logo = await readFile('src/assets/logo.svg', 'utf8')
  const folder = await readFile('src/assets/folder.svg', 'utf8')
  const downloads = [
    [prefix + '.zip', '完整项目', '已构建应用、源码、三种资源和使用指南'],
    ['FileKit-Video.html', '免安装版', '22 个工具入口，内置文档识别包'],
    ['FileKit.html', '轻量版', '12 个常规图片、文件、PDF 和文本工具'],
    [prefix + '-source.zip', '源码包', '含锁文件、测试、示例和文档'],
    [prefix + '-web.zip', '静态网站', '解压后部署到 HTTPS 网站或本机服务'],
    [prefix + '-examples.zip', '成品示例', '七项新增功能导出的九份示例'],
    ['SHA256SUMS.txt', '校验清单', '用 SHA-256 核对下载文件'],
    ['THIRD_PARTY_NOTICES.txt', '第三方声明', '组件、模型和数据使用条款'],
  ]
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>FileKit v${version} · ${kit ? '本地发布包' : '离线使用指南'}</title>
<style>
:root{--fg:#102e32;--soft:#526872;--green:#007962;--line:#d7e3e3;--mint:#e4f6ef;--bg:#f6f9f9;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--fg);background:var(--bg);line-height:1.7;scroll-padding-top:22px}
*{box-sizing:border-box}body,h1,h2,h3,p,figure,ul,ol{margin:0}body{font-size:16px}main,footer,.bar{max-width:1112px;padding-inline:30px;margin:auto}header{background:white;border-bottom:1px solid var(--line)}.bar,nav,.brand,.actions,.cap,.name,.tool,summary,.file,footer{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.bar{min-height:76px;justify-content:space-between}.brand{gap:9px;letter-spacing:-1.1px;font-size:26px;font-weight:750}.brand svg{width:36px;height:36px}.tag,.kicker{font-weight:650;font-size:13px;letter-spacing:.02em;color:var(--green)}.tag{padding:2px 9px;border-radius:6px;background:var(--mint);margin-left:5px}.kicker{display:inline-flex;align-items:center;gap:9px}.kicker:before{content:'';width:22px;height:2px;background:currentColor}
a{color:var(--green);font-weight:620;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible,summary:focus-visible{outline:3px solid #2599e7;outline-offset:4px}nav{gap:25px}nav a{font-size:14px;color:#354f57}
.hero{isolation:isolate;overflow:hidden;position:relative;margin-top:32px;border:1px solid #b7e7d6;border-radius:24px;background:linear-gradient(111deg,#edfcf5,#d7f6ef);padding:42px 44px}.hero>svg{position:absolute;z-index:-1;right:-15px;top:50%;transform:translateY(-50%);width:45%;height:auto}.copy{max-width:60%}
h1{font-size:clamp(30px,3.7vw,44px);line-height:1.3;letter-spacing:-.04em;margin:8px 0 12px}h2{font-size:26px;line-height:1.35;letter-spacing:-.02em}h3{font-size:18px}p,li{color:var(--soft)}.copy p{max-width:490px}.actions{margin-top:25px}.button{display:inline-flex;align-items:center;gap:12px;padding:10px 19px;border-radius:10px;border:1px solid var(--green);background:var(--green);color:white;font-size:15px;min-height:46px}.button:hover{background:#00644f;text-decoration:none}.button.alt{background:white;color:var(--green);border-color:#99d8c6}.button.alt:hover{background:#f4fff9}
section{margin:42px 0}.cap{justify-content:space-between;margin-bottom:16px}.cap p{font-size:14px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.box,details,.files{background:white;border:1px solid var(--line);border-radius:16px}.box{padding:22px;display:flex;flex-direction:column;gap:10px}.box>p{font-size:14px;flex:1}.box a,.note,code,.file small{overflow-wrap:anywhere}.box a{font-size:14px}.name{justify-content:space-between;gap:6px}.name small,.file small,footer{color:var(--soft);font-size:13px}.chip{font-size:13px;font-weight:700;letter-spacing:.065em;color:var(--green)}.box:nth-child(2) .chip{color:#495ac9}.box:nth-child(3) .chip{color:#b4511b}.note{border-left:3px solid #58bfa6;margin-top:17px;background:#edf7f4;padding:14px 18px;border-radius:0 9px 9px 0;color:#365a55;font-size:14px}.guide{margin-top:18px;display:grid;grid-template-columns:minmax(0,1fr) minmax(310px,41%);align-items:center;gap:36px;padding:30px;background:white;border:1px solid var(--line);border-radius:18px}.guide img{max-width:100%;display:block;margin:auto}.guide h3{margin-bottom:15px}ol,ul{padding-left:22px}li+li{margin-top:13px}li::marker{color:var(--green);font-weight:700}b,strong{color:var(--fg)}code{background:#edf3f3;color:#264954;padding:2px 5px;border-radius:5px;font: .9em ui-monospace,SFMono-Regular,Consolas,monospace}details{overflow:hidden}details+details{margin-top:10px}summary{cursor:pointer;list-style:none;padding:17px 22px;font-weight:640;flex-wrap:nowrap}summary::-webkit-details-marker{display:none}summary:hover{background:#f6fdfa}summary:after{content:'+';margin-left:auto;font-size:22px;line-height:1;color:var(--green)}details[open] summary:after{content:'−'}summary span{font-size:12px;letter-spacing:.04em;text-align:center;min-width:65px;white-space:nowrap;color:var(--green);background:var(--mint);border-radius:7px;padding:3px 8px}details p{padding:0 24px 20px}details figure{background:#f6f9f9;border-top:1px solid var(--line)}figure img{width:100%;height:auto;display:block;max-width:960px;margin:auto}.files{padding:0 22px}.file{padding:14px 0;justify-content:space-between;gap:12px}.file+.file{border-top:1px solid var(--line)}.file small{display:block}.file a{font-size:14px;overflow-wrap:anywhere;min-width:0}.credit{font-size:14px;margin:16px 0 0}footer{justify-content:space-between;padding-block:24px 46px;border-top:1px solid var(--line)}
@media(max-width:850px){.grid{gap:10px}.box{padding:16px}.hero{padding:32px}.guide{gap:18px;padding:22px;grid-template-columns:minmax(0,1fr) minmax(255px,40%)}.bar{padding-block:13px}nav{gap:17px}.name{align-items:baseline}.copy{max-width:70%}.hero>svg{right:-32px;width:39%}}
@media(max-width:680px){main,footer,.bar{padding-inline:17px}.bar{gap:8px;min-height:auto}.brand{font-size:22px}.brand svg{width:30px;height:30px}nav{justify-content:space-between;gap:10px;width:100%}nav a{font-size:13px}.hero{margin-top:18px;padding:26px 21px;border-radius:18px}.hero>svg{display:none}.copy{max-width:none}.actions{gap:9px;margin-top:18px}.button{font-size:14px;padding:9px 14px}.grid,.guide{grid-template-columns:minmax(0,1fr)}.guide{gap:25px;padding:20px}.guide img{max-width:min(100%,360px)}section{margin:30px 0}.cap{gap:6px}.cap p,.box p{font-size:14px}h2{font-size:23px}h3{font-size:17px}p,li,summary{font-size:15px}summary{padding:15px 12px;gap:8px}summary span{min-width:52px;padding-inline:4px}.file{gap:4px}.files{padding-inline:16px}details p{padding:0 15px 15px}}
@media print{header nav,.actions,footer a{display:none}.box,details,.file,.guide{break-inside:avoid}body{background:white}.hero{padding:18px}details:not([open])>p{display:block}}
</style>
</head>
<body id="top">
<header><div class="bar"><div class="brand">${logo}FileKit<span class="tag">v${version}</span></div>
<nav aria-label="页面导航"><a href="#install">离线资源</a><a href="#examples">操作图解</a>${kit ? '<a href="#downloads">全部文件</a><a href="PUBLISH.html">发布指南 ↗</a>' : '<a href="#help">常见问题</a>'}</nav></div></header>
<main>
<div class="hero"><div class="copy"><div class="kicker">${kit ? '本地发布包' : '离线使用指南'} · 22 个工具</div>
<h1>在本机处理你的文件</h1>
<p>压缩视频、制作报名照，或把会议录音转成字幕。文件由浏览器在本机处理，原件保持不变。</p>
<div class="actions"><a class="button" href="${appFile}" target="_blank" rel="noopener">打开 FileKit <span aria-hidden="true">↗</span></a><a class="button alt" href="#examples">跟着示例试用</a></div></div>${folder}</div>
<p class="note"><b>先完整解压。</b> 推荐用桌面 Chrome 或 Edge 打开 <code>${appFile}</code>。点首页「v1.3 新增 7 项」→「视频转 GIF」→「试用示例视频」，无需另外安装模型。刷新或关闭页面前请保存成品。</p>
<section id="install"><div class="cap"><h2>按需安装离线资源</h2><p>图片、视频和常规 PDF 工具无需附加资源</p></div>
<div class="grid">${packs.map(([id, title, size, desc]) => `<article class="box"><div class="chip">${id}</div><div class="name"><h3>${title}</h3><small>${size}</small></div><p>${desc}</p>${kit ? `<a download href="release/FileKit-${id}.fkpack">保存 FileKit-${id}.fkpack ↓</a>` : `<a href="#steps">${id === 'OCR' ? '已内置，无需另装' : '从 dist/packs 导入'} →</a>`}</article>`).join('')}</div>
<div class="guide" id="steps"><div><h3>${kit ? '如何导入 .fkpack 文件' : '如何从完整包安装语音工具'}</h3><ol>
<li>在免安装版右上角点齿轮，打开<b>设置 → 离线资源包</b>。找到要启用的工具卡片。</li>
<li>${kit ? '点<b>本地导入</b>。从 <code>release/</code> 中选择对应的 <code>.fkpack</code> 文件即可，无需解压。语音识别选 ASR，文字朗读选 TTS。' : '在语音识别包下点<b>选择项目中的 packs 文件夹</b>，选择完整的 <code>dist/packs</code> 文件夹。想朗读文字时，在中英朗读包下再选同一目录。'}</li>
<li>等分片校验完成。<b>已安装</b>表示已保存，<b>本次可用</b>表示关闭后需重新导入。文档识别包会显示<b>内置</b>。</li>
<li>断开外网，用「试用示例录音」转写或在「文字转语音」里点「填入示例」。尝试下载 SRT 或完整 MP3。</li>
</ol></div><img src="${docs}screenshots/packs-local.png" alt="独立 HTML 的资源卡片，显示本地导入、选择文件夹和内置状态"></div>
</section>
<section id="examples"><div class="cap"><h2>跟着示例操作</h2><p>展开步骤查看真实界面</p></div>
<details><summary><span>首页</span>拖入文件或搜索工具</summary><p>直接将文件拖到首页，按类型查看推荐。Windows 按 Ctrl + K，macOS 按 ⌘ + K。可以输入“字幕”“动图”“证件照”等关键词查找工具。</p><figure><img loading="lazy" src="${docs}screenshots/start.png" alt="FileKit 工具箱首页"></figure></details>
${examples.map(([title, type, file, tip]) => `<details><summary><span>${type}</span>${title}</summary><p>${tip}</p><figure><img loading="lazy" src="${docs}${file}" alt="${title}的实际操作页面"></figure></details>`).join('')}
<p class="credit">本地练习素材　<a download href="${docs}sample-video.mp4">样片</a>　<a download href="${docs}sample-speech.wav">录音</a>　<a download href="${docs}sample-scan.pdf">扫描件</a>　<a download href="${docs}sample-photo.png">示例照片</a>　<a download href="${docs}example-workflow.json">工作流配置</a></p>
</section>
${kit ? `<section id="downloads"><div class="cap"><h2>全部发布文件</h2><p>均已保存在本地 release 文件夹</p></div><div class="files">${downloads.map(([file, title, note]) => `<div class="file"><div><b>${title}</b><small>${note}</small></div><a download href="release/${file}">${file} ↓</a></div>`).join('')}</div></section>` : ''}
<section id="help"><div class="cap"><h2>常见问题</h2></div>
<details><summary>如何从本机服务或网页安装资源包？</summary><p>解压完整项目，在有 Node.js 的电脑上运行 <code>npm start</code> 并打开终端显示的地址，或使用托管在 HTTPS 的完整版网页。进入「设置」后，对所需资源点「安装资源包」，中断后可继续。完成后可以导出或删除。页脚的基础离线状态仅代表基础工具已就绪。</p><figure><img loading="lazy" style="max-width:436px" src="${docs}screenshots/packs-web.png" alt="网页版安装前的三个资源包"></figure><figure><img loading="lazy" style="max-width:436px" src="${docs}screenshots/packs-installed.png" alt="安装后可导出或删除"></figure></details>
<details><summary>为什么找不到安装按钮，或重新打开又要安装？</summary><p>免安装版用「本地导入」或选择整个 packs 文件夹。轻量版只包含 12 个工具，没有资源管理入口。不同浏览器、配置、协议和端口的安装状态可能不同。避免无痕模式，保留资源包备份。</p></details>
<details><summary>校验失败时怎么办？</summary><p>选择同一版本的完整资源。请按卡片匹配 ASR、TTS 或 OCR。文件夹模式下选择整个 dist/packs 目录，保留其中的 33 个分片以及原文件名。</p></details>
<details><summary>文件会被上传或覆盖吗？</summary><p>应用在浏览器中处理文件，成品另存。独立版禁止网络连接。网页会从当前站点读取程序和所选资源。所选文件、任务记录和校对稿在当前标签页关闭或刷新后清空。请先下载结果。</p></details>
</section>
</main><footer><span>FileKit v${version}　·　<a href="${app}THIRD_PARTY_NOTICES.txt">第三方许可声明</a></span><a href="#top">返回顶部 ↑</a></footer>
</body></html>`
}
