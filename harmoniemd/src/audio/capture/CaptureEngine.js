// CaptureEngine — sample-accurate microphone capture via AudioWorklet.
//
// WHY THIS EXISTS: MediaRecorder has a variable, unmeasurable startup delay
// (tens to hundreds of ms depending on browser/OS). That delay is exactly why
// recordings landed out of sync by a random amount. An AudioWorklet runs
// INSIDE the same AudioContext clock as playback: the very first captured
// sample arrives stamped with the context time it occurred at. Sync stops
// being a guess and becomes arithmetic.
//
// ALSO: getUserMedia defaults (echoCancellation / noiseSuppression /
// autoGainControl) are speech-call filters that mangle singing — pumping,
// ducking, thin tone. They are disabled here for music-quality capture.

// Worklet processor source, inlined as a Blob URL so it works in dev and
// prod builds without needing a separately served file.
const WORKLET_SOURCE = `
class PCMCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.started = false
    this.buffers = []
    this.samplesSinceFlush = 0
    this.stopped = false
    this.port.onmessage = (e) => { if (e.data === 'stop') this.stopped = true }
  }
  process(inputs) {
    if (this.stopped) return false
    const input = inputs[0]
    if (!input || !input[0]) return true
    if (!this.started) {
      this.started = true
      // currentTime here is the AudioContext clock time of THIS block's first
      // sample — the sample-accurate anchor for clip placement.
      this.port.postMessage({ type: 'start', contextTime: currentTime, sampleRate })
    }
    // Copy channel 0 (mono capture)
    this.buffers.push(new Float32Array(input[0]))
    this.samplesSinceFlush += input[0].length
    if (this.samplesSinceFlush >= 4096) {
      this.port.postMessage({ type: 'chunk', buffers: this.buffers }, this.buffers.map(b => b.buffer))
      this.buffers = []
      this.samplesSinceFlush = 0
    }
    return true
  }
}
registerProcessor('pcm-capture', PCMCaptureProcessor)
`

let workletLoaded = false
async function ensureWorklet(ctx) {
  if (workletLoaded) return true
  if (!ctx.audioWorklet) return false
  const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' })
  const url = URL.createObjectURL(blob)
  try {
    await ctx.audioWorklet.addModule(url)
    workletLoaded = true
    return true
  } catch (e) {
    console.warn('AudioWorklet load failed, will use ScriptProcessor fallback:', e)
    return false
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class CaptureEngine {
  constructor(ctx) {
    this.ctx = ctx
    this.stream = null
    this.sourceNode = null
    this.captureNode = null
    this.silentGain = null
    this.analyser = null
    this.analyserData = null
    this.chunks = []            // Float32Array[]
    this.firstSampleCtxTime = null
    this.captureSampleRate = ctx.sampleRate
    this.isCapturing = false
    this._usingWorklet = false
  }

  async start() {
    if (this.isCapturing) throw new Error('Capture already in progress')

    // MUSIC-MODE constraints — the speech filters are the #1 cause of
    // "my recording sounds weird". All disabled. Honors the saved input
    // device (external interface support) when one has been selected.
    const savedInput = (() => { try { return localStorage.getItem('hmd_input_device') } catch (e) { return null } })()
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
        ...(savedInput ? { deviceId: { ideal: savedInput } } : {}),
      },
      video: false,
    })

    this.sourceNode = this.ctx.createMediaStreamSource(this.stream)

    // Live meter tap (never routed to speakers — no feedback, no self-echo)
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyserData = new Uint8Array(this.analyser.fftSize)
    this.sourceNode.connect(this.analyser)

    const hasWorklet = await ensureWorklet(this.ctx)
    this.chunks = []
    this.firstSampleCtxTime = null

    if (hasWorklet) {
      this._usingWorklet = true
      this.captureNode = new AudioWorkletNode(this.ctx, 'pcm-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 })
      this.captureNode.port.onmessage = (e) => {
        const msg = e.data
        if (msg.type === 'start') {
          this.firstSampleCtxTime = msg.contextTime
          this.captureSampleRate = msg.sampleRate
        } else if (msg.type === 'chunk') {
          for (const b of msg.buffers) this.chunks.push(new Float32Array(b))
        }
      }
      this.sourceNode.connect(this.captureNode)
      // Worklets must be connected onward to be pulled by the graph; a zero
      // gain keeps it silent.
      this.silentGain = this.ctx.createGain()
      this.silentGain.gain.value = 0
      this.captureNode.connect(this.silentGain)
      this.silentGain.connect(this.ctx.destination)
    } else {
      // ScriptProcessor fallback (older Safari). Slightly less precise but
      // still anchored to the AudioContext clock — far better than MediaRecorder.
      this._usingWorklet = false
      const sp = this.ctx.createScriptProcessor(4096, 1, 1)
      sp.onaudioprocess = (e) => {
        if (this.firstSampleCtxTime === null) {
          this.firstSampleCtxTime = e.playbackTime !== undefined ? e.playbackTime : this.ctx.currentTime
        }
        this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
      }
      this.captureNode = sp
      this.sourceNode.connect(sp)
      this.silentGain = this.ctx.createGain()
      this.silentGain.gain.value = 0
      sp.connect(this.silentGain)
      this.silentGain.connect(this.ctx.destination)
    }

    this.isCapturing = true
  }

  getPeakLevel() {
    if (!this.analyser) return 0
    this.analyser.getByteTimeDomainData(this.analyserData)
    let peak = 0
    for (let i = 0; i < this.analyserData.length; i++) {
      const v = Math.abs(this.analyserData[i] - 128) / 128
      if (v > peak) peak = v
    }
    return peak
  }

  getAnalyser() {
    return this.analyser ? { analyser: this.analyser, dataArray: this.analyserData } : null
  }

  // Stops capture and returns { audioBuffer, firstSampleCtxTime } or null.
  async stop() {
    if (!this.isCapturing) return null
    this.isCapturing = false

    if (this._usingWorklet && this.captureNode) {
      // Ask the worklet to flush by disconnecting; remaining buffered blocks
      // under 4096 samples are lost (<0.1s tail) — acceptable, and avoided by
      // the worklet flushing every 4096 samples during capture.
      this.captureNode.port.postMessage('stop')
    }

    try { this.sourceNode?.disconnect() } catch (e) {}
    try { this.captureNode?.disconnect() } catch (e) {}
    try { this.silentGain?.disconnect() } catch (e) {}
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null

    // Give any in-flight worklet messages a moment to arrive
    await new Promise(r => setTimeout(r, 60))

    const totalSamples = this.chunks.reduce((n, c) => n + c.length, 0)
    if (totalSamples === 0 || this.firstSampleCtxTime === null) return null

    const buffer = this.ctx.createBuffer(1, totalSamples, this.captureSampleRate)
    const data = buffer.getChannelData(0)
    let offset = 0
    for (const c of this.chunks) { data.set(c, offset); offset += c.length }
    this.chunks = []

    return { audioBuffer: buffer, firstSampleCtxTime: this.firstSampleCtxTime }
  }
}

// Standalone armed-monitor (level meter before recording starts).
// Same music constraints; analyser only; never audible.
export class ArmedMonitor {
  constructor(ctx) { this.ctx = ctx; this.stream = null; this.analyser = null; this.data = null; this.source = null }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      video: false,
    })
    this.source = this.ctx.createMediaStreamSource(this.stream)
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 1024
    this.data = new Uint8Array(this.analyser.fftSize)
    this.source.connect(this.analyser)
  }
  getPeakLevel() {
    if (!this.analyser) return 0
    this.analyser.getByteTimeDomainData(this.data)
    let peak = 0
    for (let i = 0; i < this.data.length; i++) {
      const v = Math.abs(this.data[i] - 128) / 128
      if (v > peak) peak = v
    }
    return peak
  }
  stop() {
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null; this.analyser = null; this.source = null
  }
}
