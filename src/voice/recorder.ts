// 錄音(2026-10-31 多米:用打字記卡片太慢,想用講的)
//
// 用 WebView 原生的 MediaRecorder,不引新套件。輸出 webm/opus:體積是 WAV 的
// 十分之一(一小時的錄音約 30MB vs 300MB),Whisper 端吃得下。
// 參考 E:\VoiceType 的流程(錄 → 轉錄 → 潤飾),但那支是 Flutter,程式碼搬不過來,
// 搬的是流程與「最小化干預」的潤飾原則。

export type Recording = {
  blob: Blob
  mimeType: string
  durationMs: number
}

// 挑一個這台 WebView 支援的容器。Chromium / WebView2 都有 webm;
// Safari(macOS 的 WKWebView)只有 mp4,所以要逐個試
const CANDIDATE_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const t of CANDIDATE_TYPES) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return ''
}

export class VoiceRecorder {
  private recorder: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private chunks: Blob[] = []
  private startedAt = 0
  private audioCtx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private levelBuf: Uint8Array<ArrayBuffer> | null = null

  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('這個環境沒有麥克風 API')
    }
    // 取得麥克風權限。桌面版第一次會跳系統權限視窗;使用者按拒絕就丟 NotAllowedError
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    })
    const mimeType = pickMimeType()
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined)
    this.chunks = []
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data)
    }
    // 每秒切一塊:中途當掉時至少前面的還在記憶體裡,也讓長錄音不會卡在一次大 flush
    this.recorder.start(1000)
    this.startedAt = Date.now()
    this.setupLevelMeter()
  }

  // 音量表只是「我真的在收音」的回饋,拿不到就算了,不影響錄音
  private setupLevelMeter(): void {
    try {
      const Ctor = window.AudioContext
      if (!Ctor || !this.stream) return
      this.audioCtx = new Ctor()
      const src = this.audioCtx.createMediaStreamSource(this.stream)
      this.analyser = this.audioCtx.createAnalyser()
      this.analyser.fftSize = 256
      src.connect(this.analyser)
      this.levelBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount))
    } catch {
      this.analyser = null
    }
  }

  // 0–1 的即時音量
  level(): number {
    if (!this.analyser || !this.levelBuf) return 0
    this.analyser.getByteTimeDomainData(this.levelBuf)
    let peak = 0
    for (const v of this.levelBuf) {
      const d = Math.abs(v - 128)
      if (d > peak) peak = d
    }
    return Math.min(1, peak / 90)
  }

  elapsedMs(): number {
    return this.startedAt === 0 ? 0 : Date.now() - this.startedAt
  }

  async stop(): Promise<Recording> {
    const rec = this.recorder
    if (!rec) throw new Error('沒有在錄音')
    const done = new Promise<void>((resolve) => {
      rec.onstop = () => resolve()
    })
    rec.stop()
    await done
    const mimeType = rec.mimeType || 'audio/webm'
    const blob = new Blob(this.chunks, { type: mimeType })
    const durationMs = this.elapsedMs()
    this.cleanup()
    return { blob, mimeType, durationMs }
  }

  cancel(): void {
    try {
      this.recorder?.stop()
    } catch {
      // 已經停了
    }
    this.cleanup()
  }

  // 一定要關掉 track,不然作業系統的「正在使用麥克風」指示燈會一直亮著
  private cleanup(): void {
    this.stream?.getTracks().forEach((t) => t.stop())
    void this.audioCtx?.close().catch(() => undefined)
    this.stream = null
    this.recorder = null
    this.audioCtx = null
    this.analyser = null
    this.levelBuf = null
  }
}
