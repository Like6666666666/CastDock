import type { CastEvent } from '../types';

export interface DecoderCallbacks {
  onFirstFrame?: () => void;
  onFrame?: () => void;
  onSize?: (width: number, height: number) => void;
  onError?: (message: string) => void;
  onNeedReset?: () => void;
}

/** Build an RFC 6381 codec string such as "avc1.640028" from an Annex-B SPS NAL. */
export function parseAvcCodec(config: Uint8Array): string | null {
  let i = 0;
  while (i + 3 < config.length) {
    let start = -1;
    if (config[i] === 0 && config[i + 1] === 0) {
      if (config[i + 2] === 1) start = i + 3;
      else if (config[i + 2] === 0 && config[i + 3] === 1) start = i + 4;
    }
    if (start >= 0 && start < config.length) {
      const nalType = config[start] & 0x1f;
      if (nalType === 7 && start + 3 < config.length) {
        const hex = (n: number) => n.toString(16).padStart(2, '0');
        return `avc1.${hex(config[start + 1])}${hex(config[start + 2])}${hex(config[start + 3])}`;
      }
      i = start + 1;
    } else {
      i++;
    }
  }
  return null;
}

/**
 * Decodes the scrcpy H.264 Annex-B stream with WebCodecs and paints frames on
 * a 2D canvas. Config packets (SPS/PPS) are combined with the next keyframe,
 * as required by the WebCodecs AVC registration for Annex-B streams.
 */
export class PhoneDecoder {
  private ctx: CanvasRenderingContext2D | null;
  private decoder: VideoDecoder | null = null;
  private config: { codec: string; raw: Uint8Array } | null = null;
  private configured = false;
  private seq = 0;
  private disposed = false;
  private gotFirstFrame = false;
  private errorNotified = false;
  private lastResetRequest = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private cb: DecoderCallbacks,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false });
  }

  resetForNewCast() {
    this.closeDecoder();
    this.config = null;
    this.configured = false;
    this.seq = 0;
    this.gotFirstFrame = false;
    this.errorNotified = false;
    this.lastResetRequest = 0;
  }

  dispose() {
    this.disposed = true;
    this.closeDecoder();
  }

  private closeDecoder() {
    const d = this.decoder;
    this.decoder = null;
    if (d) {
      try {
        if (d.state !== 'closed') d.close();
      } catch {
        // ignore
      }
    }
  }

  private resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.cb.onSize?.(w, h);
  }

  private nextTs() {
    this.seq += 1;
    return Math.round(this.seq * 16666.667);
  }

  handleEvent(evt: CastEvent) {
    if (this.disposed) return;
    if (evt.type === 'session') {
      this.closeDecoder();
      this.config = null;
      this.configured = false;
      this.seq = 0;
      this.resize(evt.width, evt.height);
      return;
    }
    if (evt.type !== 'frame') return;

    if (evt.config) {
      const codec = parseAvcCodec(evt.data) || this.config?.codec || 'avc1.640028';
      this.config = { codec, raw: new Uint8Array(evt.data) };
      this.configured = false;
      return;
    }

    if (!this.config) return;
    if (!this.decoder) {
      if (!this.createDecoder()) return;
    }
    const dec = this.decoder!;

    if (!this.configured) {
      if (!evt.keyFrame) return;
      this.decodeWithConfig(evt.data);
      return;
    }

    // If frames are piling up, restart from this keyframe rather than adding latency.
    if (evt.keyFrame && dec.decodeQueueSize > 2) {
      this.configured = false;
      this.decodeWithConfig(evt.data);
      return;
    }

    this.decodeChunk(evt.keyFrame ? 'key' : 'delta', evt.data);
  }

  private createDecoder(): boolean {
    this.closeDecoder();
    try {
      this.decoder = new VideoDecoder({
        output: (frame) => this.onOutput(frame),
        error: (err) => this.onDecoderError(err),
      });
      return true;
    } catch (err) {
      this.notifyError(`无法创建视频解码器：${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  private configureDecoder() {
    const dec = this.decoder;
    const cfg = this.config;
    if (!dec || !cfg) throw new Error('decoder not ready');
    // "no-preference" lets Chromium pick a hardware decoder when one is
    // available and fall back to the bundled software decoder otherwise.
    // ("prefer-hardware" rejects asynchronously on machines without a GPU
    // decoder, which breaks playback on VMs and some laptops.)
    dec.configure({ codec: cfg.codec, optimizeForLatency: true, hardwareAcceleration: 'no-preference' });
  }

  private decodeWithConfig(keyData: Uint8Array) {
    const dec = this.decoder;
    const cfg = this.config;
    if (!dec || !cfg) return;
    const combined = new Uint8Array(cfg.raw.length + keyData.length);
    combined.set(cfg.raw, 0);
    combined.set(keyData, cfg.raw.length);
    try {
      this.configureDecoder();
      dec.decode(
        new EncodedVideoChunk({ type: 'key', timestamp: this.nextTs(), data: combined }),
      );
      this.configured = true;
    } catch (err) {
      this.handleDecodeError(err);
    }
  }

  private decodeChunk(type: EncodedVideoChunkType, payload: Uint8Array) {
    const dec = this.decoder;
    if (!dec) return;
    try {
      dec.decode(
        new EncodedVideoChunk({
          type,
          timestamp: this.nextTs(),
          data: new Uint8Array(payload),
        }),
      );
    } catch (err) {
      this.handleDecodeError(err);
    }
  }

  private onOutput(frame: VideoFrame) {
    try {
      if (this.disposed) return;
      const w = frame.displayWidth || frame.codedWidth;
      const h = frame.displayHeight || frame.codedHeight;
      this.resize(w, h);
      const ctx = this.ctx || (this.ctx = this.canvas.getContext('2d', { alpha: false }));
      if (ctx) ctx.drawImage(frame, 0, 0, this.canvas.width, this.canvas.height);
      if (!this.gotFirstFrame) {
        this.gotFirstFrame = true;
        this.cb.onFirstFrame?.();
      }
      this.errorNotified = false;
      this.cb.onFrame?.();
    } catch (err) {
      this.notifyError(`画面渲染失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      frame.close();
    }
  }

  private notifyError(message: string) {
    if (this.errorNotified) return;
    this.errorNotified = true;
    this.cb.onError?.(message);
  }

  private requestReset() {
    const now = Date.now();
    if (now - this.lastResetRequest < 1500) return;
    this.lastResetRequest = now;
    this.cb.onNeedReset?.();
  }

  private onDecoderError(err: unknown) {
    if (this.disposed) return;
    this.configured = false;
    this.closeDecoder();
    this.notifyError(`视频解码异常：${err instanceof Error ? err.message : String(err)}`);
    this.requestReset();
  }

  private handleDecodeError(err: unknown) {
    if (this.disposed) return;
    this.configured = false;
    this.closeDecoder();
    this.notifyError('视频解码异常，正在重新同步画面…');
    this.requestReset();
  }
}