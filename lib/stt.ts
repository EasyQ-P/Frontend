"use client";

// 강연자 마이크 음성 → 음성 인식 서버로 보낼 프레임 (설계서 6.2.5 · 7.3.10).
// 서버는 16kHz · 모노 · 16비트 PCM만 받는다. 브라우저 마이크는 보통 44.1kHz/48kHz라서
// AudioWorklet 안에서 16kHz로 줄이고 0.1초(1,600샘플)씩 잘라 넘긴다.
// 음성은 메모리에서만 다루고 저장하지 않는다.

export const SAMPLE_RATE = 16_000;
/** 프레임 하나의 길이 (ms). 서버 버퍼는 0.1초 프레임 50개(5초) 기준이다 */
export const FRAME_MS = 100;
const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000;
/** 프레임 머리말: 스트림 UUID 16바이트 · 순번 uint32 · 시작 ms uint64 (빅엔디언) */
const HEADER_BYTES = 28;

// AudioWorklet 코드. 파일을 따로 두지 않고 Blob URL로 올린다.
// 들어오는 샘플을 16kHz로 줄이고(구간 평균), 1,600샘플이 모이면 Int16 PCM과 음량(RMS)을 보낸다.
const WORKLET = `
class EasyqPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${SAMPLE_RATE};
    this.pos = 0;
    this.sum = 0;
    this.count = 0;
    this.out = new Int16Array(${FRAME_SAMPLES});
    this.n = 0;
    this.energy = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i];
      this.count++;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.sum / this.count));
        this.sum = 0;
        this.count = 0;
        this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.energy += v * v;
        if (this.n === this.out.length) {
          const level = Math.sqrt(this.energy / this.n);
          this.port.postMessage({ pcm: this.out.buffer, level }, [this.out.buffer]);
          this.out = new Int16Array(${FRAME_SAMPLES});
          this.n = 0;
          this.energy = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("easyq-pcm", EasyqPcm);
`;

export type MicError = "denied" | "notfound" | "unsupported" | "failed";

export class MicFailure extends Error {
  constructor(readonly kind: MicError) {
    super(kind);
  }
}

/** 마이크를 열어 0.1초마다 16kHz PCM 프레임과 음량(0~1)을 넘긴다 */
export class MicCapture {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;

  async start(onFrame: (pcm: Int16Array, level: number) => void) {
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") throw new MicFailure("unsupported");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      throw new MicFailure(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "notfound" : "failed");
    }
    try {
      this.ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      try {
        await this.ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      this.node = new AudioWorkletNode(this.ctx, "easyq-pcm", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1 });
      this.node.port.onmessage = (m: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => onFrame(new Int16Array(m.data.pcm), m.data.level);
      this.ctx.createMediaStreamSource(this.stream).connect(this.node);
      // 버튼을 누른 뒤에 만들어도 브라우저가 멈춘 상태로 만들 때가 있다
      if (this.ctx.state === "suspended") await this.ctx.resume();
    } catch {
      this.stop();
      throw new MicFailure("failed");
    }
  }

  stop() {
    if (this.node) this.node.port.onmessage = null;
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.node = null;
    this.stream = null;
    this.ctx = null;
  }
}

function uuidBytes(uuid: string) {
  const hex = uuid.replace(/-/g, "");
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** 서버로 보내는 바이너리 프레임. 시작 ms는 이 스트림 안에서의 위치(순번 × 0.1초)다 */
export function buildFrame(streamId: string, sequence: number, pcm: Int16Array) {
  const buf = new ArrayBuffer(HEADER_BYTES + pcm.byteLength);
  const view = new DataView(buf);
  new Uint8Array(buf, 0, 16).set(uuidBytes(streamId));
  view.setUint32(16, sequence, false);
  view.setBigUint64(20, BigInt(sequence * FRAME_MS), false);
  // 서버는 little-endian PCM16을 Gemini에 그대로 넘긴다 (브라우저 Int16Array도 little-endian)
  new Uint8Array(buf, HEADER_BYTES).set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  return buf;
}

/** 강연 시작 기준 ms → "12:34" 또는 "1:02:03" */
export function clockMs(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
