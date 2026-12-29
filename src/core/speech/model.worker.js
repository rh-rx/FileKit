// Runs in a new classic worker. Only verified, preloaded resources are passed in.
// Keep the vendor scripts in their own script scopes, without CDN or FS access.
;(() => {
  let engine, vad
  const rate = 16000
  const fail = () => self.postMessage({ type: 'error', code: 'speech' })
  self.onunhandledrejection = fail
  function bootstrap({ id, language, strong, files, wasm, data, version }) {
    if (id === 'tts' && version === '2.0.4-f15-shuffle1') {
      // Reverse the byte shuffle applied before gzip, in place, off the UI thread.
      const bytes = new Uint8Array(data)
      const block = new Uint8Array(65536)
      for (let base = 0; base + block.length <= bytes.length; base += block.length) {
        block.set(bytes.subarray(base, base + block.length))
        for (let n = 0; n < 16384; n++) {
          const i = base + n * 4
          bytes[i] = block[n]
          bytes[i + 1] = block[n + 16384]
          bytes[i + 2] = block[n + 32768]
          bytes[i + 3] = block[n + 49152]
        }
      }
    }
    self.Module = {
      wasmBinary: new Uint8Array(wasm),
      getPreloadedPackage: (_path, length) => {
        if (data.byteLength !== length) throw Error('integrity')
        return data
      },
      onAbort: fail,
      print: () => {},
      printErr: () => {},
      onRuntimeInitialized() {
        try {
          if (id === 'tts') {
            engine = createOfflineTts(self.Module)
          } else {
            const create = globalThis[Symbol.for('sherpaOnnx.createVad')]
            const Recognizer = globalThis[Symbol.for('sherpaOnnx.OfflineRecognizer')]
            vad = create(self.Module, {
              sileroVad: {
                model: 'silero_vad.onnx',
                threshold: strong ? 0.25 : 0.5,
                minSilenceDuration: 0.35,
                minSpeechDuration: 0.2,
                maxSpeechDuration: 24,
              },
              tenVad: { model: '' },
              fireRedVad: { model: '' },
              numThreads: 1,
              provider: 'cpu',
              bufferSizeInSeconds: 35,
            })
            engine = new Recognizer(
              {
                modelConfig: {
                  tokens: './tokens.txt',
                  numThreads: 1,
                  provider: 'cpu',
                  debug: 0,
                  senseVoice: { model: './sense-voice.onnx', language, useInverseTextNormalization: 1 },
                },
              },
              self.Module,
            )
          }
          self.postMessage({ type: 'ready' })
        } catch {
          fail()
        }
      },
    }
    for (const file of files) {
      const url = URL.createObjectURL(new Blob([file], { type: 'text/javascript' }))
      try {
        importScripts(url)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  }
  function transcribe({ samples, offset }) {
    const stream = vad.createStream()
    const regions = []
    function collect() {
      while (!vad.isEmpty(stream)) {
        const segment = vad.front(stream)
        vad.pop(stream)
        if (segment.start < 0 || !segment.samples.length) continue
        const limit = Math.min(samples.length, segment.start + segment.samples.length)
        for (let start = segment.start; start < limit; start += rate * 25) {
          regions.push({ start, end: Math.min(limit, start + 25 * rate) })
        }
      }
    }
    try {
      for (let i = 0; i < samples.length; i += 4 * rate) {
        stream.acceptWaveform(rate, samples.subarray(i, i + 4 * rate))
        while (vad.isReady(stream)) vad.process(stream)
        collect()
        self.postMessage({
          type: 'progress',
          fraction: 0.08 * Math.min(1, (i + 4 * rate) / samples.length),
        })
      }
      vad.flush(stream)
      collect()
    } finally {
      stream.free()
    }
    const lines = []
    for (const [index, region] of regions.entries()) {
      const prev = regions[index - 1],
        next = regions[index + 1]
      const start = Math.max(
        0,
        region.start - 3200,
        prev ? Math.round((prev.end + region.start) / 2) : 0,
      )
      const end = Math.min(
        samples.length,
        region.end + 3200,
        next ? Math.round((region.end + next.start) / 2) : samples.length,
      )
      if (end <= start) continue
      const slice = samples.subarray(start, end)
      const current = engine.createStream()
      try {
        current.acceptWaveform(rate, slice)
        engine.decode(current)
        const result = engine.getResult(current)
        const text = result.text.replace(/<\|[^|]*\|>/g, '').trim()
        if (text)
          lines.push({
            start: Math.round((start / rate + offset) * 1000),
            end: Math.round((end / rate + offset) * 1000),
            text,
          })
      } finally {
        current.free()
      }
      self.postMessage({ type: 'progress', fraction: 0.08 + (0.92 * (index + 1)) / regions.length })
    }
    self.postMessage({ type: 'result', value: lines })
  }
  self.onmessage = ({ data }) => {
    try {
      if (data.id) return bootstrap(data)
      if (data.samples) return transcribe(data)
      const audio = engine.generate({ text: data.text, sid: 0, speed: data.speed })
      const samples = audio.samples
      if (engine.sampleRate !== rate || samples.length < rate / 20) throw Error('empty')
      self.postMessage({ type: 'result', value: samples }, [samples.buffer])
    } catch {
      fail()
    }
  }
})()
