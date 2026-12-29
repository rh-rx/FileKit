# FileKit 1.3.0 · Runtime sources and redistribution notes

The application uses third-party libraries, models and data under separate licenses. The recorder, PDF parser and text entered by users are never sent to these projects. Network URLs below identify upstream sources for developers. FileKit itself uses packaged, versioned resources.

## Speech

- [sherpa-onnx v2.0.4](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4) · Apache-2.0. The JavaScript, WebAssembly, SenseVoice and Silero VAD files are repackaged unchanged. FileKit modifies the bundled Matcha and Vocos models as described below. The upstream identifiers and SHA-256 digests are pinned in scripts/packs.mjs. ONNX Runtime is distributed under MIT.
- SenseVoiceSmall by FunAudioLLM / FunASR, Alibaba Group. [Original model](https://huggingface.co/FunAudioLLM/SenseVoiceSmall) · [FunASR Model License v1.1 and SenseVoiceSmall clarification](https://github.com/QwenAudio/SenseVoice/blob/main/MODEL_LICENSE.md). The sherpa-onnx INT8 conversion is distributed under this grant. See SenseVoiceSmall.md. [Silero VAD](https://github.com/snakers4/silero-vad) · MIT.
- Matcha TTS Chinese / English by dengcunqin. [Original model, tokens, lexicon and 16 kHz vocoder](https://modelscope.cn/models/dengcunqin/matcha_tts_zh_en_20251010) · Apache-2.0 per the model card. [Conversion notes](https://huggingface.co/csukuangfj/matcha-icefall-zh-en/blob/main/README.md). [Matcha-TTS](https://github.com/shivammehta25/Matcha-TTS) and [Vocos](https://github.com/charactr-platform/vocos) are MIT-licensed. This distribution exposes one fixed voice and no cloning API.
- **FileKit modification to Matcha / Vocos, 2026-12-29.** For the on-device release, scripts/compact-voice.mjs rounds the larger FP32 weight tensors (at least 32 KiB) to 15 fraction bits with round-to-nearest-even. The exponent, data types, network graph, tokens, lexicon and sample rate are preserved. A reversible byte shuffle compresses the result for delivery. The pack version is 2.0.4-f15-shuffle1. Obtain the unmodified models from the pinned upstream sherpa-onnx release.

## Documents

- [PDF.js](https://github.com/mozilla/pdf.js) 6.5.438 · Apache-2.0. The static build includes the applicable CMap, standard font and codec notices. The PDF viewer does not run embedded document scripts.
- [Tesseract.js](https://github.com/naptha/tesseract.js) and [Tesseract.js-core](https://github.com/naptha/tesseract.js-core) 7.0.0 · Apache-2.0. The host passes the installed language codes to the initialization message. The two language packages @tesseract.js-data/chi_sim and @tesseract.js-data/eng 1.0.0 use the 4.0.0_best_int data. Package manifests identify the wrappers as MIT. The [upstream trained data](https://github.com/tesseract-ocr/tessdata_fast) uses Apache-2.0.
- [docx](https://github.com/dolanmiu/docx) 9.22.0 · MIT. [gifenc](https://github.com/mattdesl/gifenc) 1.0.3 · MIT.

## Media encoders

[Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 and its AAC/MP3 encoder packages are used unmodified under MPL-2.0. Their source including the C bridges is available in these npm archives.

- [Mediabunny source](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz)
- [AAC encoder and build flags](https://registry.npmjs.org/@mediabunny/aac-encoder/-/aac-encoder-1.66.8.tgz)
- [MP3 encoder and build flags](https://registry.npmjs.org/@mediabunny/mp3-encoder/-/mp3-encoder-1.66.8.tgz)

The encoders include unmodified [FFmpeg source at 60a2818](https://github.com/FFmpeg/FFmpeg/archive/60a2818f76dcd1fee3155b1791304af104a0fc1b.tar.gz) under LGPL-2.1-or-later and [LAME 3.100](https://sourceforge.net/projects/lame/files/lame/3.100/lame-3.100.tar.gz/download) under LGPL-2.0-or-later. The encoder READMEs and license texts are included in THIRD_PARTY_NOTICES.txt. The READMEs list the exact toolchain, sources, provenance and build commands. To relink, rebuild the applicable WASM and encoder package as documented, replace the corresponding package in node_modules/@mediabunny after npm ci, then run npm run build. The source project includes the complete client and worker build scripts. Modification for personal use and reverse engineering for debugging these library modifications are permitted.

## Distribution

Read the notices in dist/THIRD_PARTY_NOTICES.txt and licenses/ before redistribution. Preserve attribution, the applicable copyrights and source availability for the exact builds you ship, including corresponding LGPL sources and relinking instructions. No license for the project author's own code has been selected by this release.
