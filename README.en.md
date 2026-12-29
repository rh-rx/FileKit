# FileKit v1.3.0

[简体中文](README.md) · [Download portable HTML](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html) · [All downloads](https://github.com/rh-rx/FileKit/releases/tag/v1.3.0) · [Home](docs/screenshots/start-en.png) · [What's new in Chinese](docs/v1.3.md) · [Workflows](docs/example-workflow.json) · [Third-party components and models](licenses/SOURCES.md)

FileKit runs 22 local image, video, audio, PDF, file and text tools in your browser. Drop files onto the home page for suggestions. All processing runs on your device and leaves your originals untouched. The app has no upload endpoint and requires no API key.

![FileKit home screen, drop zone, search and tool categories](docs/screenshots/start-en.png)

## Quick start

Download [FileKit-Video.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-Video.html) (18.3 MB), save it locally and open it with a recent desktop Chrome or Edge. Choose English in Settings. Try **Video to GIF → Try sample video**, select seconds 1 to 4, then create and download the GIF. This works without an extra pack.

### Optional offline downloads

| Task | File | When to get it |
| --- | --- | --- |
| Speech to text and subtitles | [Transcription · 160.4 MB](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-ASR.fkpack) | Import for TXT, SRT and WebVTT |
| Read a draft as MP3 | [Narration · 86.8 MB](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-TTS.fkpack) | Import for text to speech |
| Scans to editable Word | [Document OCR · 8.9 MB](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-OCR.fkpack) | Built into the portable HTML. Optional manual import on the web |

Open **Settings → Offline packs**, click **Import** on the matching card and select the downloaded `.fkpack` as is. Wait for **Installed** or **Built in**. If a pack says **This tab**, keep the file for later sessions. To test without a network, use the sample audio, two-page PDF or built-in narration draft. [Illustrated instructions in Chinese](docs/offline.md) · [SHA-256 checksums](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/SHA256SUMS.txt) · [Example outputs](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-examples.zip) · [Third-party notices](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/THIRD_PARTY_NOTICES.txt)

### Other ways to run FileKit

- Extract [the full offline ZIP](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0.zip) completely. Open `FileKit-Guide.html` for a local visual guide in Chinese. On Windows, run `Start-FileKit.cmd`. On macOS, use `Start-FileKit.command`. With a recent Node.js installed, these open the loopback server. Without Node, they open the standalone HTML.
- On any desktop with Node.js, run `npm start` from the extracted `FileKit` directory and open [the local app](http://127.0.0.1:8765/v1.3.html). The command needs no dependency installation. If the port is busy, use the URL printed in the terminal. Press Ctrl+C to stop.
- Open `dist/FileKit-Video.html` in a recent desktop Chrome or Edge for a portable app with 22 tools and built-in OCR. In either speech tool, choose **Select the project packs folder** and select `dist/packs`, or import the matching `.fkpack`. The smaller [FileKit.html](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit.html) only contains the 12 classic non-media tools.
- For a static site, extract [FileKit-v1.3.0-web.zip](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-web.zip) and serve its contents over HTTPS. Keep the relative paths, packs and license notices. Use `index.html` or `v1.3.html` to bypass an older cached entry point. Subdirectory hosting is supported.
- For a source checkout or [FileKit-v1.3.0-source.zip](https://github.com/rh-rx/FileKit/releases/download/v1.3.0/FileKit-v1.3.0-source.zip), follow the development steps below. Generated assets and models are excluded from Git.

On managed computers that restrict local HTML, use a hosted site or the loopback server. Python 3 is another option. Run `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist` in the extracted project and open [the local page](http://127.0.0.1:4173/v1.3.html).

Choose **7 new tools in v1.3** on the home page. Use Ctrl + K or ⌘ + K for search. All seven tools include examples.

## New in 1.3

| Tool | How it works |
| --- | --- |
| Compress video · `#/video-compress` | Enter a limit in MB, MiB or bytes. Estimate from samples, encode and check the final byte count. A missed limit is explicitly flagged. Resolution, audio and frame rate stay under your control. |
| Video to GIF · `#/gif` | Choose a clip up to 10 seconds or 150 frames. Adjust width, frame rate, palette and looping. GIF has no audio. |
| Extract audio · `#/extract` | Audition one track, export MP3 or WAV, or copy a complete compatible AAC track into M4A. Send the original track directly to transcription. |
| Convert video · `#/video-convert` | Convert MP4, MOV or WebM to MP4 or WebM. Actual codec support depends on the device. Encrypted content, HEVC and HDR are limited. |
| Transcribe audio · `#/transcribe` | Select up to 30 minutes of Mandarin or English. Listen, edit segment times, split and merge sentences, then save TXT, SRT or WebVTT. |
| PDF to Word with OCR · `#/ocr` | Read the text layer and recognize scanned English or simplified Chinese. Correct pages or make simple tables before saving editable DOCX. Up to 100 pages at a time. Complex layouts need manual review. |
| Text to speech · `#/tts` | Read a draft or corrected text in one Mandarin voice with English support. Adjust speed and gaps, preview a segment and save an MP3. Limit of 5,000 characters, 180 segments and 20 minutes. |

Install the optional OCR (8.9 MB), transcription (160.4 MB) or narration (86.8 MB) pack from its tool or Settings. The web app downloads these files from its own origin. The full ZIP includes all three, so the loopback server can install them offline. Wait for the base app to become available offline and each pack to say **Installed** before disconnecting. If storage is unavailable, the pack will only last for the current tab. Different origins and browser profiles have separate storage.

## Capture, mute and trim

Choose **Video**, open one of the following tools, then select **Try sample video**. Alternatively, drop a video on the page. FileKit checks the tracks and displays size, duration, display dimensions, rotation, approximate frame rate and codecs. Other files remain pending while you work on one video.

| Tool | How to use it |
| --- | --- |
| Capture a frame · `#/cover` | Scrub, type a position or nudge in 0.1-second steps. Save as JPG or PNG, or continue in Compress images or Resize images. |
| Mute video · `#/mute` | Remove all audio tracks. The separate preview volume control only changes playback. |
| Trim video · `#/trim` | Drag the handles or type seconds, preview the export range and confirm changes. Optionally remove all audio in the same operation. |

The [sample](docs/sample-video.mp4) has one independent picture per second. Choosing 1.3 to 5.2 seconds offers a three-second clip from 2 to 5. FileKit only moves boundaries inward and never widens a selection on its own. A shorter selection may contain no complete segment.

![Selecting a video clip in FileKit](docs/video.png)

- Capture requires browser decoding. Mute and trim support ordinary MP4 or MOV with one H.264 video track. Audio preservation requires AAC. WebM is available for inspection and browser-supported still capture. HDR colors may differ. Encrypted content is unsupported.
- The input budget for remuxing is 160 MiB on typical desktops and 48 MiB on mobile or low-memory devices. One MiB equals 1,048,576 bytes. Pixel, timing and track limits also apply. The tools copy compressed packets. Use Compress video for a byte limit. Quick trimming requires keyframe boundaries.
- FileKit checks the exported MP4 by reading it again, comparing packet payloads and timing, and decoding the beginning, middle and end. Separate subtitles, artwork and data tracks are omitted. Review anything visible in the frames before sharing.
- Download before switching tools. Video drafts keep only the source reference, position and options for the current tab. History keeps the task summary. Changing a video operation or leaving the workspace releases the output.

## Application photos

1. Select **Photo assistant** and choose **Try an example photo** to try the supplied [illustration](docs/sample-photo.png) offline. The default example uses JPG, 413 × 579 pixels and a maximum of 200 KB. Change these to match the recipient’s rules. One KB is 1,024 bytes. Select **Bytes** for an exact limit.
2. Review the original image and move or zoom the crop. Each photo in the batch has its own framing. You can check for byte-identical photos, remove them from the list and undo the change. Save up to 30 local presets without photos or crop positions.
3. Matching originals may retain their metadata. **Remove location and camera data** forces re-encoding and another check. Check the background and face size yourself.
4. Start processing. FileKit reads the exported bytes, checks the format, dimensions and size, and shows the output name. Fixed sizes stay fixed. Lossless PNG can exceed the limit. The main download contains only files that passed. Revise the settings and retry the unmet files or explicitly download them separately.

![Final checks in the Chinese interface](docs/check.png)

FileKit reads common image, video and PDF signatures and checks video tracks before falling back to file names and browser types. Mixed selections can be processed in groups. Remaining files stay in the pending list. Ctrl + K opens search over the active tool. Press Esc to dismiss it. Return to a draft from the home screen to resume files, order and settings. Some image and file tools can also restore their results. Reloading or closing the tab clears drafts, pending files and history.

## Tools

| Area | Operations |
| --- | --- |
| Images | Enforce a byte limit or adjust quality, convert to JPG, PNG or WebP, resize, remove original metadata, crop ID photos |
| Video | Check streams, capture a still, remove audio, trim on safe boundaries, compress, convert, extract audio, create a GIF |
| Audio | Transcribe speech, edit subtitles, generate MP3 narration |
| PDFs | Create PDFs from ordered images, merge documents, split by page or group and extract custom page ranges, convert scans to editable Word documents |
| Files | Preview batch names, add numbering, replace text, add prefixes or suffixes, compare contents to find duplicate files |
| Text | Clean spacing, remove duplicate lines, count lines and characters, review line changes |

Save a sequence of up to 12 image and naming steps in Workflows. Reorder them with the arrows and import or export their JSON settings. The [example](docs/example-workflow.json) crops to 413 × 579 pixels, enforces a 200 KB JPG limit, then assigns sequential names. Adjust the settings for the specific application. The [older format](docs/example-workflow-v1.0.json) still works. Later encoding can increase file size. The optional `requirements` object stores final checks independently of the steps. Without it, the app infers targets such as size limits and ID photo dimensions. Requested metadata removal remains in force. A compliant earlier image can be selected when a later conversion fails and the earlier format meets all the checks.

## Privacy and practical limits

FileKit has no file upload endpoint or external analytics. Fonts, icons and dependencies ship with the build. The browser stores language, appearance, favorites, saved workflows and photo presets. Exported workflows include rule values and names. The service worker caches only app assets. Installed packs and verified chunks are stored in IndexedDB when available. Clearing site data removes cached assets, packs and local preferences.

- Download your results before closing or refreshing the page. History retains the last 30 tasks in memory, with about 200 MB reserved for recent downloads. Older downloads can expire sooner.
- Up to 500 files per batch. ZIP export stores files in a single folder without additional compression and numbers name collisions. Split batches above 400 MB or download files individually. Duplicate detection keeps the first byte-identical file in each group.
- Image support depends on browser codecs. Inputs include JPEG, PNG, WebP, BMP and AVIF. Only one frame is processed. The limit is 40 megapixels, with at most 16,384 pixels per side. Transparent pixels become white in JPEG. A matching file under a target size can be kept byte-for-byte, including its metadata. Use metadata removal explicitly if needed. It does not hide visible content. ID photo crops keep the existing background.
- The metadata check covers common EXIF, XMP and text markers in JPEG, PNG and WebP. The GPS directory flag can be detected without interpreting coordinates. Unknown structures may be marked unverified. Checks cannot guarantee that all hidden information is gone.
- Encrypted PDFs are unsupported. Merging and splitting may invalidate signatures or discard interactive forms and bookmarks. Image pages use JPG. You can export up to 500 documents at once. Page numbers start at 1 and ranges like `3, 1-2` preserve the specified order.
- Text input files must be UTF-8 and no larger than 512 KB each. Compare large changes in sections.
- Browser memory, codecs, clipboard access, workers and folder access vary by device. Use trusted input files.

## Development

Use Node.js 22.12+ or 24 LTS and npm.

~~~sh
npm ci
npm run packs
npm run dev
~~~

The first full build from Git uses `curl` and `tar` with bzip2 support to fetch pinned releases from GitHub and check their SHA-256 digests. A complete ZIP reuses verified copies from `dist/packs`. You can skip `npm run packs` for basic development with manual speech pack imports.

If you already have the release packs, run `npm run packs:import -- ../FileKit-ASR.fkpack ../FileKit-TTS.fkpack ../FileKit-OCR.fkpack` with the paths to one or more files. The script verifies the chunks before writing to `public/packs/`. This prepares build assets. Each browser still installs the packs separately.

Open the URL printed by Vite. Run `npm run check` for TypeScript, `npm test` for Vitest and `npm run build:full` for the PWA and portable HTML. Use `npm run preview` to serve the production build. Service worker caching is disabled in development.

~~~sh
npm run build:full
npx playwright install chromium
npm run test:e2e
~~~

To use an installed Chromium, set `CHROMIUM_PATH` to its executable and skip browser installation. The tests cover offline loading, browser downloads, image dimensions and metadata, PDF ordering, archives, queue behavior, workflows and responsive layouts.

The optional `npm run test:quality` checks the production build offline on 30 synthetic scanned pages and 30 narration phrases. It writes an OCR error report, DOCX, MP3 and an optional FFmpeg log to `test-results/quality/`. Run after the regular browser tests.

Run `npm run screenshots` after building to recreate the documentation screenshots using the local samples. Chromium needs a Chinese font for these screenshots.

Video tests use synthetic fixtures in `tests/media/`. If FFmpeg and ffprobe are on your path, independent checks compare the downloaded bytes and timing and measure flash-to-audio sync. Optional `npm run sample:video` and `npm run fixtures:video` regenerate the committed media with FFmpeg. The browser app needs no FFmpeg installation.

Run `npm run release` to build, run unit tests and package three ZIPs, three .fkpack files, two standalone HTML files, license notices and SHA-256 checksums in `release/`. For GitHub Pages, publish the web ZIP contents at the root of a dedicated deployment branch, then select that branch in **Settings → Pages**.

The code uses Vue 3, TypeScript, Vite, Web Workers, Canvas, WebCodecs, Mediabunny, sherpa-onnx, PDF.js, Tesseract.js, docx, pdf-lib, fflate, diff, Inter and Lucide. Third-party notices are embedded in the portable HTML and included as `dist/THIRD_PARTY_NOTICES.txt`. Mediabunny 1.66.8 is distributed under the MPL-2.0. The [official source archive](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) includes the original TypeScript in `src/`. The maintainer has not yet selected a license for the project itself.
