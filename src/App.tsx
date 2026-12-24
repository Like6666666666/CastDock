import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Cable,
  CheckCircle2,
  Gamepad2,
  Home,
  Info,
  Keyboard,
  Layers,
  Loader2,
  Maximize,
  Minimize,
  Monitor,
  MonitorPlay,
  Pin,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Send,
  Smartphone,
  Square,
  Usb,
  Video,
  Volume1,
  Volume2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppInfo, CameraInfo, CastSettings, DeviceInfo } from './types';
import { PhoneDecoder } from './lib/phoneDecoder';
import {
  ACTION_DOWN,
  ACTION_MOVE,
  ACTION_UP,
  KEYCODE,
  META_CTRL_ON,
  META_META_ON,
  META_SHIFT_ON,
  TYPE_RESET_VIDEO,
  TYPE_ROTATE_DEVICE,
  encodeBackOrScreenOn,
  encodeEmpty,
  encodeKeycode,
  encodeScroll,
  encodeSetClipboard,
  encodeText,
  encodeTouch,
} from './lib/control';

type Mode = 'phone' | 'uvc';
type PhoneState = 'idle' | 'connecting' | 'streaming' | 'error';
type UvcState = 'idle' | 'starting' | 'live' | 'error';
type ToastKind = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
  actionLabel?: string;
  onAction?: () => void;
}

const UVC_RES_OPTIONS = [
  { value: '1920x1080', w: 1920, h: 1080, label: '1920 × 1080' },
  { value: '1280x720', w: 1280, h: 720, label: '1280 × 720' },
  { value: '0x0', w: 0, h: 0, label: '设备默认' },
];
const UVC_FPS_OPTIONS = [
  { value: 60, label: '60 FPS' },
  { value: 30, label: '30 FPS' },
  { value: 0, label: '设备默认' },
];

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function deviceStateLabel(state: string) {
  if (state === 'unauthorized') return '等待授权';
  if (state === 'offline') return '离线';
  if (state === 'no permissions') return '无权限';
  return state;
}

function friendlyMediaError(err: unknown): string {
  const e = err as { name?: string; message?: string } | null;
  const name = e?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return '没有相机/采集卡访问权限，请在 Windows 设置 → 隐私和安全性 → 相机 中允许桌面应用访问';
  }
  if (name === 'NotFoundError') return '未找到该采集设备，请重新插拔采集卡后刷新设备列表';
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '采集卡被其他程序占用（如 OBS、相机应用），请关闭后重试';
  }
  if (name === 'OverconstrainedError') return '采集卡不支持所选分辨率或帧率，请改用“设备默认”后重试';
  if (name === 'AbortError') return '采集卡启动被中断，请重新插拔采集卡后重试';
  return `无法打开采集卡：${e?.message || '未知错误'}`;
}

interface ToolButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
  title?: string;
}

function ToolButton({ icon: Icon, label, onClick, disabled, active, danger, title }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`tool-btn${active ? ' active' : ''}${danger ? ' danger' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title || label}
    >
      <Icon size={18} />
      <span>{label}</span>
    </button>
  );
}

export default function App() {
  const [mode, setMode] = useState<Mode>('phone');
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  // Phone (ADB / scrcpy) state
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const [selectedSerial, setSelectedSerial] = useState('');
  const [phoneState, setPhoneState] = useState<PhoneState>('idle');
  const [phoneMessage, setPhoneMessage] = useState('');
  const [settings, setSettings] = useState<CastSettings>({ maxSize: 1920, maxFps: 60, bitRate: 8_000_000 });

  // UVC capture card state
  const [cameras, setCameras] = useState<CameraInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [uvcState, setUvcState] = useState<UvcState>('idle');
  const [uvcMessage, setUvcMessage] = useState('');
  const [uvcRes, setUvcRes] = useState('1920x1080');
  const [uvcFps, setUvcFps] = useState(60);

  // Shared stage state
  const [videoInfo, setVideoInfo] = useState({ width: 0, height: 0 });
  const [deviceLabel, setDeviceLabel] = useState('');
  const [hasFrame, setHasFrame] = useState(false);
  const [stats, setStats] = useState({ fps: 0, mbps: 0 });
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [textValue, setTextValue] = useState('');
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stageFocused, setStageFocused] = useState(false);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const decoderRef = useRef<PhoneDecoder | null>(null);
  const startingRef = useRef(false);
  const startAttemptRef = useRef(0);
  const pointerDownRef = useRef(false);
  const lastMoveSentRef = useRef(0);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const framesRef = useRef(0);
  const bytesRef = useRef(0);
  const hasFrameRef = useRef(false);
  const clipboardSeqRef = useRef(1n);
  const toastTimerRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStartingRef = useRef(false);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recStartedAtRef = useRef(0);
  const uvcStreamRef = useRef<MediaStream | null>(null);
  const uvcActiveRef = useRef<{ alive: boolean } | null>(null);
  const uvcCancelRef = useRef<(() => void) | null>(null);

  // Latest-value refs for async / long-lived callbacks
  const modeRef = useRef(mode);
  const phoneStateRef = useRef(phoneState);
  const uvcStateRef = useRef(uvcState);
  const selectedSerialRef = useRef(selectedSerial);
  const activeRef = useRef(false);
  modeRef.current = mode;
  phoneStateRef.current = phoneState;
  uvcStateRef.current = uvcState;
  selectedSerialRef.current = selectedSerial;
  activeRef.current = mode === 'phone' ? phoneState === 'streaming' : uvcState === 'live';

  const selectedDevice = useMemo(
    () => devices.find((d) => d.serial === selectedSerial) || null,
    [devices, selectedSerial],
  );
  const selectedCameraInfo = useMemo(
    () => cameras.find((c) => c.deviceId === selectedCamera) || null,
    [cameras, selectedCamera],
  );

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function pushToast(
    text: string,
    kind: ToastKind = 'info',
    action?: { label: string; onClick: () => void },
  ) {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({
      id: Date.now() + Math.random(),
      text,
      kind,
      actionLabel: action?.label,
      onAction: action?.onClick,
    });
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      action ? 8000 : 4000,
    );
  }

  function sendControl(bytes: Uint8Array) {
    window.castdock.sendControl(bytes);
  }

  function sendKeyWithMeta(keycode: number, metaState = 0) {
    sendControl(encodeKeycode(0, keycode, 0, metaState));
    sendControl(encodeKeycode(1, keycode, 0, metaState));
  }

  function sendBack() {
    sendControl(encodeBackOrScreenOn(0));
    sendControl(encodeBackOrScreenOn(1));
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0a1020';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    hasFrameRef.current = false;
    setHasFrame(false);
  }

  function markFirstFrame() {
    if (!hasFrameRef.current) {
      hasFrameRef.current = true;
      setHasFrame(true);
    }
  }

  async function refreshDevices() {
    setDevicesLoading(true);
    try {
      const res = await window.castdock.listDevices();
      if (!res.ok) {
        setDeviceError(res.error || '检测设备失败');
        setDevices([]);
        return;
      }
      setDeviceError('');
      setDevices(res.devices);
      setSelectedSerial((prev) => {
        if (prev && res.devices.some((d) => d.serial === prev)) return prev;
        const ready = res.devices.find((d) => d.state === 'device');
        return ready?.serial || res.devices[0]?.serial || '';
      });
    } catch (err) {
      setDeviceError('检测设备失败：' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDevicesLoading(false);
    }
  }

  async function refreshCameras() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const list: CameraInfo[] = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `视频采集设备 ${i + 1}`,
        }));
      setCameras(list);
      setSelectedCamera((prev) => {
        if (prev && list.some((c) => c.deviceId === prev)) return prev;
        return list[0]?.deviceId || '';
      });
    } catch {
      setCameras([]);
    }
  }

  async function saveBlob(
    blob: Blob,
    defaultName: string,
    filters: { name: string; extensions: string[] }[],
    subdir = 'CastDock',
  ) {
    try {
      const data = await blob.arrayBuffer();
      const res = await window.castdock.saveFile({ defaultName, data, filters, subdir });
      if (res.ok && res.path) {
        const savedPath = res.path;
        pushToast(`已保存：${savedPath}`, 'success', {
          label: '打开位置',
          onClick: () => window.castdock.showItemInFolder(savedPath),
        });
      } else if (!res.canceled && res.error) {
        pushToast(res.error, 'error');
      }
    } catch (err) {
      pushToast('保存失败：' + (err instanceof Error ? err.message : String(err)), 'error');
    }
  }

  function screenshot() {
    if (!hasFrameRef.current) {
      pushToast('当前没有画面可截图', 'error');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          pushToast('截图失败', 'error');
          return;
        }
        const tag = modeRef.current === 'uvc' ? '采集' : '投屏';
        await saveBlob(blob, `CastDock-${tag}-${stamp()}.png`, [
          { name: 'PNG 图片', extensions: ['png'] },
        ]);
      },
      'image/png',
    );
  }

  // -------------------------------------------------------------------------
  // Recording
  // -------------------------------------------------------------------------
  function pickRecorderMime(): { mime: string; ext: string } {
    const candidates: [string, string][] = [
      ['video/mp4;codecs=avc1.640028', 'mp4'],
      ['video/mp4', 'mp4'],
      ['video/webm;codecs=h264', 'webm'],
      ['video/webm;codecs=vp9', 'webm'],
      ['video/webm;codecs=vp8', 'webm'],
      ['video/webm', 'webm'],
    ];
    for (const [mime, ext] of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
        return { mime, ext };
      }
    }
    return { mime: '', ext: 'webm' };
  }

  async function startRecording() {
    if (recorderRef.current || recStartingRef.current) return;
    if (!hasFrameRef.current) {
      pushToast('当前没有画面可录制', 'error');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    recStartingRef.current = true;

    const modeAtStart = modeRef.current;
    const fps = modeAtStart === 'uvc' ? uvcFps || 30 : settings.maxFps || 60;
    const tag = modeAtStart === 'uvc' ? '采集' : '投屏';
    let stream: MediaStream | null = null;
    let rec: MediaRecorder | null = null;
    let sessionId = '';
    try {
      try {
        stream = canvas.captureStream(fps);
      } catch {
        pushToast('无法从当前画面创建录制流', 'error');
        return;
      }
      const { mime, ext } = pickRecorderMime();
      try {
        rec = new MediaRecorder(stream, {
          ...(mime ? { mimeType: mime } : {}),
          videoBitsPerSecond: modeAtStart === 'phone' ? settings.bitRate || 8_000_000 : 12_000_000,
        });
      } catch (err) {
        try {
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        pushToast('当前环境不支持录制：' + (err instanceof Error ? err.message : String(err)), 'error');
        return;
      }

      const begin = await window.castdock.beginRecording();
      if (!begin.ok || !begin.id) {
        throw new Error(begin.error || '无法创建录制临时文件');
      }
      sessionId = begin.id;

      // Write each MediaRecorder chunk to a temp file as it arrives so long
      // recordings never accumulate in renderer memory or cross IPC in one blob.
      let writeChain: Promise<void> = Promise.resolve();
      let bytes = 0;
      let failed = false;
      rec.ondataavailable = (e) => {
        if (!e.data || e.data.size <= 0) return;
        bytes += e.data.size;
        const blob = e.data;
        writeChain = writeChain.then(async () => {
          if (failed) return;
          try {
            const buf = await blob.arrayBuffer();
            const res = await window.castdock.writeRecordingChunk(sessionId, buf);
            if (!res.ok) {
              failed = true;
              pushToast(res.error || '写入录制文件失败', 'error');
            }
          } catch (err) {
            failed = true;
            pushToast('写入录制文件失败：' + (err instanceof Error ? err.message : String(err)), 'error');
          }
        });
      };
      rec.onerror = () => {
        failed = true;
        try {
          if (rec && rec.state !== 'inactive') rec.stop();
        } catch {
          // ignore
        }
        pushToast('录制过程出错，已停止', 'error');
      };
      rec.onstop = async () => {
        try {
          stream?.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        if (recorderRef.current === rec) recorderRef.current = null;
        recStreamRef.current = null;
        setRecording(false);
        await writeChain.catch(() => {});
        if (bytes === 0 || failed) {
          await window.castdock
            .finishRecording({ id: sessionId, discard: true })
            .catch(() => {});
          if (bytes === 0) pushToast('录制内容为空，未保存', 'error');
          return;
        }
        let result;
        try {
          result = await window.castdock.finishRecording({
            id: sessionId,
            defaultName: `CastDock-${tag}-${stamp()}.${ext}`,
            filters: [{ name: ext === 'mp4' ? 'MP4 视频' : 'WebM 视频', extensions: [ext] }],
          });
        } catch (err) {
          await window.castdock
            .finishRecording({ id: sessionId, discard: true })
            .catch(() => {});
          pushToast('保存录制文件失败：' + (err instanceof Error ? err.message : String(err)), 'error');
          return;
        }
        if (result.ok && result.path) {
          const savedPath = result.path;
          pushToast(`已保存：${savedPath}`, 'success', {
            label: '打开位置',
            onClick: () => window.castdock.showItemInFolder(savedPath),
          });
        } else if (!result.canceled && result.error) {
          pushToast(result.error, 'error');
        }
      };

      rec.start(1000);
      recorderRef.current = rec;
      recStreamRef.current = stream;
      recStartedAtRef.current = Date.now();
      setRecSeconds(0);
      setRecording(true);
    } catch (err) {
      try {
        stream?.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      if (sessionId) {
        await window.castdock
          .finishRecording({ id: sessionId, discard: true })
          .catch(() => {});
      }
      recorderRef.current = null;
      recStreamRef.current = null;
      pushToast('无法开始录制：' + (err instanceof Error ? err.message : String(err)), 'error');
    } finally {
      recStartingRef.current = false;
    }
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (!rec) return;
    try {
      if (rec && rec.state !== 'inactive') rec.stop();
    } catch {
      // ignore
    }
  }

  // -------------------------------------------------------------------------
  // Phone session control
  // -------------------------------------------------------------------------
  async function startPhone() {
    const dev = devices.find((d) => d.serial === selectedSerial);
    if (!dev) {
      pushToast('请先选择一台 USB 设备', 'error');
      return;
    }
    if (phoneState === 'connecting' || phoneState === 'streaming') return;
    if (dev.state !== 'device') {
      pushToast(
        dev.state === 'unauthorized'
          ? '请查看手机屏幕，点击“允许 USB 调试”后重试'
          : '设备当前不可用，请重新插拔 USB-C 数据线',
        'error',
      );
      return;
    }
    if (recorderRef.current) stopRecording();
    stopUvcInternal();
    setUvcState('idle');
    setUvcMessage('');

    decoderRef.current?.resetForNewCast();
    clearCanvas();
    setVideoInfo({ width: 0, height: 0 });
    setDeviceLabel(dev.model || dev.serial);
    const attempt = ++startAttemptRef.current;
    startingRef.current = true;
    setPhoneState('connecting');
    setPhoneMessage('正在准备有线投屏…');
    let res: { ok: boolean; error?: string };
    try {
      res = await window.castdock.startCast(dev.serial, settings);
    } catch (err) {
      res = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    if (attempt !== startAttemptRef.current) return;
    startingRef.current = false;
    if (!res.ok) {
      const msg = res.error || '连接失败';
      setPhoneState('error');
      setPhoneMessage(msg);
      pushToast(msg, 'error');
    }
  }

  async function stopPhone() {
    startAttemptRef.current += 1;
    startingRef.current = false;
    try {
      await window.castdock.stopCast();
    } catch {
      // ignore
    }
    if (recorderRef.current) stopRecording();
    decoderRef.current?.resetForNewCast();
    clearCanvas();
    pointerDownRef.current = false;
    setPhoneState('idle');
    setPhoneMessage('');
    setDeviceLabel('');
    setVideoInfo({ width: 0, height: 0 });
  }

  // -------------------------------------------------------------------------
  // UVC capture control
  // -------------------------------------------------------------------------
  function stopUvcInternal() {
    const active = uvcActiveRef.current;
    if (active) active.alive = false;
    uvcActiveRef.current = null;
    if (uvcCancelRef.current) {
      try {
        uvcCancelRef.current();
      } catch {
        // ignore
      }
      uvcCancelRef.current = null;
    }
    if (uvcStreamRef.current) {
      try {
        uvcStreamRef.current.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
      } catch {
        // ignore
      }
      uvcStreamRef.current = null;
    }
    const v = videoElRef.current;
    if (v) {
      try {
        v.srcObject = null;
      } catch {
        // ignore
      }
    }
  }

  async function stopUvc() {
    if (recorderRef.current) stopRecording();
    stopUvcInternal();
    clearCanvas();
    setUvcState('idle');
    setUvcMessage('');
    setDeviceLabel('');
    setVideoInfo({ width: 0, height: 0 });
  }

  async function startUvc() {
    if (!selectedCamera) {
      pushToast('请先选择 USB 采集卡设备', 'error');
      return;
    }
    if (uvcState === 'starting' || uvcState === 'live') return;
    if (phoneStateRef.current !== 'idle') {
      await stopPhone();
    }
    if (recorderRef.current) stopRecording();
    stopUvcInternal();
    setUvcState('starting');
    setUvcMessage('正在打开采集卡…');
    setDeviceLabel(selectedCameraInfo?.label || 'USB 采集卡');

    const base: MediaTrackConstraints = { deviceId: { exact: selectedCamera } };
    const opt = UVC_RES_OPTIONS.find((o) => o.value === uvcRes);
    const videoConstraint: MediaTrackConstraints = { ...base };
    if (opt && opt.w > 0) {
      videoConstraint.width = { ideal: opt.w };
      videoConstraint.height = { ideal: opt.h };
    }
    if (uvcFps > 0) {
      videoConstraint.frameRate = { ideal: uvcFps, max: uvcFps };
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
    } catch (firstErr) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: base, audio: false });
      } catch (secondErr) {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        setUvcState('error');
        setUvcMessage(friendlyMediaError(secondErr ?? firstErr));
        setDeviceLabel('');
        return;
      }
    }
    if (!stream) return;

    uvcStreamRef.current = stream;
    const videoEl = videoElRef.current;
    if (!videoEl) {
      stopUvcInternal();
      setUvcState('error');
      setUvcMessage('视频组件未就绪，请重试');
      return;
    }
    videoEl.srcObject = stream;
    videoEl.muted = true;
    try {
      await videoEl.play();
    } catch {
      // autoplay should be allowed for muted video; ignore transient errors
    }

    // Wait briefly for the first decoded frame so we know the real dimensions.
    await new Promise<void>((resolve) => {
      if (videoEl.videoWidth > 0) return resolve();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        videoEl.removeEventListener('loadedmetadata', finish);
        resolve();
      };
      videoEl.addEventListener('loadedmetadata', finish);
      window.setTimeout(finish, 1200);
    });

    const track = stream.getVideoTracks()[0];
    const st = track.getSettings();
    const w = videoEl.videoWidth || st.width || 1280;
    const h = videoEl.videoHeight || st.height || 720;
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = w;
      canvas.height = h;
    }
    setVideoInfo({ width: w, height: h });
    setHasFrame(false);
    hasFrameRef.current = false;
    setDeviceLabel(track.label || selectedCameraInfo?.label || 'USB 采集卡');
    setUvcState('live');
    setUvcMessage('采集卡画面已接入');

    const active = { alive: true };
    uvcActiveRef.current = active;

    const draw = () => {
      if (!active.alive) return;
      const v = videoElRef.current;
      const c = canvasRef.current;
      if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
        if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          setVideoInfo({ width: v.videoWidth, height: v.videoHeight });
        }
        const ctx = c.getContext('2d', { alpha: false });
        if (ctx) ctx.drawImage(v, 0, 0, c.width, c.height);
        framesRef.current += 1;
        if (!hasFrameRef.current) {
          hasFrameRef.current = true;
          setHasFrame(true);
        }
      }
      schedule();
    };

    const schedule = () => {
      if (!active.alive) return;
      const v = videoElRef.current as
        | (HTMLVideoElement & {
            requestVideoFrameCallback?: (cb: () => void) => number;
            cancelVideoFrameCallback?: (id: number) => void;
          })
        | null;
      if (!v) return;
      if (typeof v.requestVideoFrameCallback === 'function') {
        let handle = 0;
        handle = v.requestVideoFrameCallback(() => draw());
        uvcCancelRef.current = () => {
          try {
            v.cancelVideoFrameCallback?.(handle);
          } catch {
            // ignore
          }
        };
      } else {
        const handle = requestAnimationFrame(() => draw());
        uvcCancelRef.current = () => cancelAnimationFrame(handle);
      }
    };
    schedule();

    track.onended = () => {
      if (!active.alive) return;
      stopUvcInternal();
      clearCanvas();
      setUvcState('idle');
      setUvcMessage('');
      setVideoInfo({ width: 0, height: 0 });
      pushToast('采集卡已断开，请检查连接', 'error');
    };
  }

  // -------------------------------------------------------------------------
  // Mode switching / window helpers
  // -------------------------------------------------------------------------
  function switchMode(next: Mode) {
    if (next === mode) return;
    if (recorderRef.current) stopRecording();
    setStageFocused(false);
    setStats({ fps: 0, mbps: 0 });
    if (next === 'uvc') {
      void stopPhone();
      setMode('uvc');
      void refreshCameras();
    } else {
      stopUvcInternal();
      setUvcState('idle');
      setUvcMessage('');
      clearCanvas();
      setVideoInfo({ width: 0, height: 0 });
      setDeviceLabel('');
      setMode('phone');
      void refreshDevices();
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // ignore
    }
  }

  async function togglePin() {
    try {
      const next = await window.castdock.setAlwaysOnTop(!alwaysOnTop);
      setAlwaysOnTop(next);
      pushToast(next ? '窗口已置顶' : '已取消置顶');
    } catch {
      // ignore
    }
  }

  function sendTypedText() {
    const text = textValue;
    if (!text.trim()) return;
    if (phoneStateRef.current !== 'streaming') {
      pushToast('请先连接手机后再发送文本', 'error');
      return;
    }
    clipboardSeqRef.current += 1n;
    sendControl(encodeSetClipboard(clipboardSeqRef.current, text, true));
    setTextModalOpen(false);
    setTextValue('');
    pushToast('已发送文本并执行粘贴', 'success');
  }

  // -------------------------------------------------------------------------
  // Effects
  // -------------------------------------------------------------------------

  // Create the phone decoder once the canvas is mounted.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dec = new PhoneDecoder(canvas, {
      onFirstFrame: () => {
        markFirstFrame();
      },
      onFrame: () => {
        framesRef.current += 1;
      },
      onSize: (w, h) => setVideoInfo({ width: w, height: h }),
      onError: (msg) => pushToast(msg, 'error'),
      onNeedReset: () => {
        if (modeRef.current === 'phone' && phoneStateRef.current === 'streaming') {
          sendControl(encodeEmpty(TYPE_RESET_VIDEO));
        }
      },
    });
    decoderRef.current = dec;
    clearCanvas();
    return () => {
      dec.dispose();
      decoderRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // App info, global cast events, device change listener.
  useEffect(() => {
    let alive = true;
    window.castdock
      .getAppInfo()
      .then((info) => {
        if (alive) setAppInfo(info);
      })
      .catch(() => {});
    void refreshDevices();
    void refreshCameras();

    const unsub = window.castdock.onCastEvent((evt) => {
      if (!alive) return;
      if (evt.type === 'state') {
        if (evt.state === 'streaming') {
          setPhoneState('streaming');
          setPhoneMessage(evt.message || '投屏已连接');
        } else if (evt.state === 'error') {
          setPhoneState('error');
          setPhoneMessage(evt.message || '连接失败');
        } else {
          if (!startingRef.current && evt.state === 'preparing') {
            // ignore late events from a stopped session
          }
          setPhoneState('connecting');
          setPhoneMessage(evt.message || '正在连接…');
        }
      } else if (evt.type === 'meta') {
        if (evt.deviceName) setDeviceLabel(evt.deviceName);
      } else if (evt.type === 'session') {
        setVideoInfo({ width: evt.width, height: evt.height });
        decoderRef.current?.handleEvent(evt);
      } else if (evt.type === 'frame') {
        bytesRef.current += evt.data.byteLength;
        decoderRef.current?.handleEvent(evt);
      } else if (evt.type === 'error') {
        pushToast(evt.message, 'error');
      } else if (evt.type === 'closed') {
        if (startingRef.current) return; // old session closing during a new start
        if (evt.reason === 'start-failed' || evt.reason === 'replaced') return;
        if (recorderRef.current) stopRecording();
        if (evt.reason === 'error' && evt.message) {
          decoderRef.current?.resetForNewCast();
          clearCanvas();
          setVideoInfo({ width: 0, height: 0 });
          setPhoneState('error');
          setPhoneMessage(evt.message);
          pushToast(evt.message, 'error');
        } else {
          setPhoneState('idle');
          setPhoneMessage('');
          setDeviceLabel('');
          clearCanvas();
          setVideoInfo({ width: 0, height: 0 });
        }
      }
    });

    const onDeviceChange = () => {
      void refreshCameras();
      if (modeRef.current === 'phone' && phoneStateRef.current === 'idle') void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

    return () => {
      alive = false;
      unsub();
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll ADB devices while idle in phone mode so plugging a phone in just works.
  useEffect(() => {
    if (mode !== 'phone' || phoneState !== 'idle') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await window.castdock.listDevices();
        if (res.ok) {
          setDeviceError('');
          setDevices(res.devices);
          setSelectedSerial((prev) => {
            if (prev && res.devices.some((d) => d.serial === prev)) return prev;
            const ready = res.devices.find((d) => d.state === 'device');
            return ready?.serial || res.devices[0]?.serial || '';
          });
        }
      } catch {
        // ignore transient poll errors
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [mode, phoneState]);

  // Stats (once per second).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const frames = framesRef.current;
      framesRef.current = 0;
      const bytes = bytesRef.current;
      bytesRef.current = 0;
      if (activeRef.current) {
        setStats({
          fps: frames,
          mbps: modeRef.current === 'phone' ? (bytes * 8) / 1_000_000 : 0,
        });
      } else {
        setStats({ fps: 0, mbps: 0 });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Recording timer.
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setRecSeconds(Math.floor((Date.now() - recStartedAtRef.current) / 1000));
    }, 400);
    return () => window.clearInterval(timer);
  }, [recording]);

  // Fullscreen state tracking.
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Native wheel listener (passive: false) for scroll forwarding.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (mode !== 'phone' || phoneState !== 'streaming' || !hasFrameRef.current) return;
      const c = canvasRef.current;
      if (!c) return;
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const sw = c.width;
      const sh = c.height;
      const x = clamp(((e.clientX - rect.left) / rect.width) * sw, 0, sw - 1);
      const y = clamp(((e.clientY - rect.top) / rect.height) * sh, 0, sh - 1);
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      sendControl(encodeScroll(x, y, sw, sh, dx / 100, -dy / 100, 0));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, phoneState]);

  // Keyboard forwarding (when not typing in a UI field).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        void toggleFullscreen();
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing =
        !!t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable);
      if (typing || textModalOpen) return;
      if (mode !== 'phone' || phoneState !== 'streaming') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen();
        else sendBack();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const map: Record<string, number> = {
          a: KEYCODE.A,
          c: KEYCODE.C,
          v: KEYCODE.V,
          x: KEYCODE.X,
          z: KEYCODE.Z,
          s: KEYCODE.S,
        };
        const code = map[e.key.toLowerCase()];
        if (code) {
          e.preventDefault();
          sendKeyWithMeta(code, e.ctrlKey ? META_CTRL_ON : META_META_ON);
        }
        return;
      }
      if (e.altKey) return;
      const specials: Record<string, number> = {
        Backspace: KEYCODE.DEL,
        Delete: KEYCODE.FORWARD_DEL,
        Enter: KEYCODE.ENTER,
        Tab: KEYCODE.TAB,
        ArrowUp: KEYCODE.DPAD_UP,
        ArrowDown: KEYCODE.DPAD_DOWN,
        ArrowLeft: KEYCODE.DPAD_LEFT,
        ArrowRight: KEYCODE.DPAD_RIGHT,
        Home: KEYCODE.MOVE_HOME,
        End: KEYCODE.MOVE_END,
        PageUp: KEYCODE.PAGE_UP,
        PageDown: KEYCODE.PAGE_DOWN,
        ' ': KEYCODE.SPACE,
      };
      const code = specials[e.key];
      if (code) {
        e.preventDefault();
        sendKeyWithMeta(code, e.key === 'Tab' && e.shiftKey ? META_SHIFT_ON : 0);
        return;
      }
      if (e.key.length === 1) {
        e.preventDefault();
        sendControl(encodeText(e.key));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, phoneState, textModalOpen]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      const active = uvcActiveRef.current;
      if (active) active.alive = false;
      try {
        uvcStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      try {
        window.castdock.stopCast();
      } catch {
        // ignore
      }
    };
  }, []);

  // -------------------------------------------------------------------------
  // Pointer handlers for phone touch injection
  // -------------------------------------------------------------------------
  function coordsFromClient(clientX: number, clientY: number) {
    const c = canvasRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const sw = c.width;
    const sh = c.height;
    return {
      x: clamp(((clientX - rect.left) / rect.width) * sw, 0, sw - 1),
      y: clamp(((clientY - rect.top) / rect.height) * sh, 0, sh - 1),
      sw,
      sh,
    };
  }

  function canControlPhone() {
    return mode === 'phone' && phoneState === 'streaming' && hasFrameRef.current;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!canControlPhone()) return;
    if (e.button === 2) {
      e.preventDefault();
      sendBack();
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    setStageFocused(true);
    const p = coordsFromClient(e.clientX, e.clientY);
    if (!p) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pointerDownRef.current = true;
    lastPointerRef.current = { x: p.x, y: p.y };
    lastMoveSentRef.current = 0;
    sendControl(encodeTouch(ACTION_DOWN, p.x, p.y, p.sw, p.sh, 1, 1, 1));
  }

  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!pointerDownRef.current || !canControlPhone()) return;
    const now = performance.now();
    if (now - lastMoveSentRef.current < 8) return;
    lastMoveSentRef.current = now;
    const p = coordsFromClient(e.clientX, e.clientY);
    if (!p) return;
    lastPointerRef.current = { x: p.x, y: p.y };
    sendControl(encodeTouch(ACTION_MOVE, p.x, p.y, p.sw, p.sh, 1, 0, 1));
  }

  function finishPointer(e: ReactPointerEvent<HTMLCanvasElement>, isCancel = false) {
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!canControlPhone()) return;
    let p = isCancel ? null : coordsFromClient(e.clientX, e.clientY);
    if (!p) {
      const c = canvasRef.current;
      if (!c) return;
      p = { x: lastPointerRef.current.x, y: lastPointerRef.current.y, sw: c.width, sh: c.height };
    }
    sendControl(encodeTouch(ACTION_UP, p.x, p.y, p.sw, p.sh, 0, 0, 0));
  }

  // -------------------------------------------------------------------------
  // Derived UI values
  // -------------------------------------------------------------------------
  const active = mode === 'phone' ? phoneState === 'streaming' : uvcState === 'live';
  const busy = mode === 'phone' ? phoneState === 'connecting' : uvcState === 'starting';
  const hasError = mode === 'phone' ? phoneState === 'error' : uvcState === 'error';
  const statusClass = active ? 'ok' : hasError ? 'err' : busy ? 'busy' : 'idle';
  const streamingPhone = phoneState === 'streaming';

  const topTitle =
    mode === 'phone'
      ? streamingPhone
        ? deviceLabel || selectedDevice?.model || '手机投屏'
        : busy
          ? '正在连接…'
          : hasError
            ? '连接失败'
            : '手机有线投屏'
      : uvcState === 'live'
        ? deviceLabel || 'USB 采集卡'
        : uvcState === 'starting'
          ? '正在打开采集卡…'
          : uvcState === 'error'
            ? '采集卡打开失败'
            : '采集卡 / Switch 模式';

  const topSub =
    mode === 'phone'
      ? busy
        ? phoneMessage || '正在建立 USB 投屏通道…'
        : streamingPhone
          ? `USB-C 有线直连 · ${selectedDevice?.osLabel || 'Android'} · 无需采集卡`
          : hasError
            ? phoneMessage
            : 'USB-C 对 USB-C 数据线直连 · 无需采集卡'
      : uvcState === 'live'
        ? 'UVC 免驱采集 · HDMI 输入 · 支持 Switch / 任意 HDMI 设备'
        : uvcState === 'starting'
          ? uvcMessage
          : uvcState === 'error'
            ? uvcMessage
            : 'Switch 底座 HDMI → UVC 采集卡 → 电脑';

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className={`app${isFullscreen ? ' fullscreen' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">
            <Monitor size={22} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-name">CastDock</div>
            <div className="brand-sub">有线投屏采集台</div>
          </div>
        </div>

        <div className="mode-switch">
          <button
            type="button"
            className={`mode-btn${mode === 'phone' ? ' active' : ''}`}
            onClick={() => switchMode('phone')}
          >
            <Smartphone size={18} />
            <div className="mode-text">
              <b>手机投屏</b>
              <span>Android / HarmonyOS</span>
            </div>
          </button>
          <button
            type="button"
            className={`mode-btn${mode === 'uvc' ? ' active' : ''}`}
            onClick={() => switchMode('uvc')}
          >
            <Gamepad2 size={18} />
            <div className="mode-text">
              <b>采集卡模式</b>
              <span>Switch / HDMI 设备</span>
            </div>
          </button>
        </div>

        <div className="sidebar-scroll">
          {mode === 'phone' ? (
            <>
              <section className="panel">
                <div className="panel-head">
                  <span>USB 设备</span>
                  <button
                    type="button"
                    className="icon-btn"
                    title="刷新设备列表"
                    onClick={() => void refreshDevices()}
                    disabled={devicesLoading}
                  >
                    <RefreshCw size={14} className={devicesLoading ? 'spin' : ''} />
                  </button>
                </div>
                {deviceError && (
                  <div className="alert error">
                    <AlertCircle size={14} />
                    <span>{deviceError}</span>
                  </div>
                )}
                {devices.length === 0 && !deviceError && (
                  <div className="empty-small">
                    {devicesLoading ? '正在扫描 USB 设备…' : '未发现设备'}
                    <span>
                      {devicesLoading
                        ? '首次连接需要唤醒 ADB 服务'
                        : '请用支持数据传输的 USB-C 线连接手机'}
                    </span>
                  </div>
                )}
                <div className="device-list">
                  {devices.map((d) => (
                    <button
                      type="button"
                      key={d.serial}
                      className={`device-item${selectedSerial === d.serial ? ' selected' : ''}`}
                      onClick={() => {
                        if (phoneState === 'idle' || phoneState === 'error') setSelectedSerial(d.serial);
                      }}
                    >
                      <div className="device-avatar">
                        {d.osFamily === 'HarmonyOS' ? (
                          <span className="avatar-letter">H</span>
                        ) : (
                          <Smartphone size={16} />
                        )}
                      </div>
                      <div className="device-info">
                        <div className="device-name">{d.model || d.serial}</div>
                        <div className="device-meta">
                          {d.osLabel || deviceStateLabel(d.state)} · {d.serial}
                        </div>
                      </div>
                      <span className={`device-dot ${d.state}`} title={deviceStateLabel(d.state)} />
                    </button>
                  ))}
                </div>
                {selectedDevice?.state === 'unauthorized' && (
                  <div className="alert warn">
                    <AlertCircle size={14} />
                    <span>请查看手机屏幕，点击“允许 USB 调试”</span>
                  </div>
                )}
                {selectedDevice?.state === 'offline' && (
                  <div className="alert warn">
                    <AlertCircle size={14} />
                    <span>设备离线，请重新插拔 USB-C 数据线</span>
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="panel-head">
                  <span>投屏参数</span>
                </div>
                <label className="field">
                  <span>画质上限</span>
                  <select
                    value={settings.maxSize}
                    disabled={phoneState === 'connecting' || phoneState === 'streaming'}
                    onChange={(e) => setSettings((s) => ({ ...s, maxSize: Number(e.target.value) }))}
                  >
                    <option value={0}>原画（设备原生分辨率）</option>
                    <option value={1920}>1920（推荐）</option>
                    <option value={1600}>1600</option>
                    <option value={1280}>1280（省带宽）</option>
                    <option value={960}>960</option>
                  </select>
                </label>
                <label className="field">
                  <span>帧率</span>
                  <select
                    value={settings.maxFps}
                    disabled={phoneState === 'connecting' || phoneState === 'streaming'}
                    onChange={(e) => setSettings((s) => ({ ...s, maxFps: Number(e.target.value) }))}
                  >
                    <option value={60}>60 FPS（推荐）</option>
                    <option value={30}>30 FPS（省电）</option>
                  </select>
                </label>
                <label className="field">
                  <span>视频码率</span>
                  <select
                    value={settings.bitRate}
                    disabled={phoneState === 'connecting' || phoneState === 'streaming'}
                    onChange={(e) => setSettings((s) => ({ ...s, bitRate: Number(e.target.value) }))}
                  >
                    <option value={16000000}>16 Mbps（超清）</option>
                    <option value={8000000}>8 Mbps（推荐）</option>
                    <option value={4000000}>4 Mbps（流畅省带宽）</option>
                  </select>
                </label>
                <p className="field-hint">画质上限为设备端编码的最长边；参数在下次连接时生效。</p>
              </section>

              <div className="sidebar-action">
                {phoneState === 'connecting' ? (
                  <button type="button" className="btn danger" onClick={() => void stopPhone()}>
                    <Square size={15} /> 取消连接
                  </button>
                ) : streamingPhone ? (
                  <button type="button" className="btn danger" onClick={() => void stopPhone()}>
                    <Square size={15} /> 断开连接
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void startPhone()}
                    disabled={!selectedDevice || selectedDevice.state !== 'device'}
                  >
                    <Play size={16} /> 开始投屏
                  </button>
                )}
                <p className="action-hint">
                  <Usb size={13} /> USB-C ↔ USB-C · 无需采集卡
                </p>
              </div>
            </>
          ) : (
            <>
              <section className="panel">
                <div className="panel-head">
                  <span>采集设备（UVC）</span>
                  <button
                    type="button"
                    className="icon-btn"
                    title="刷新采集设备"
                    onClick={() => void refreshCameras()}
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
                {cameras.length === 0 && (
                  <div className="empty-small">
                    未检测到视频采集设备
                    <span>请插入 USB 采集卡，或检查驱动是否已安装</span>
                  </div>
                )}
                <div className="device-list">
                  {cameras.map((c) => (
                    <button
                      type="button"
                      key={c.deviceId}
                      className={`device-item${selectedCamera === c.deviceId ? ' selected' : ''}`}
                      onClick={() => {
                        if (uvcState === 'idle' || uvcState === 'error') setSelectedCamera(c.deviceId);
                      }}
                    >
                      <div className="device-avatar">
                        <Video size={16} />
                      </div>
                      <div className="device-info">
                        <div className="device-name">{c.label}</div>
                        <div className="device-meta">USB 视频采集设备</div>
                      </div>
                      <span className="device-dot device" />
                    </button>
                  ))}
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <span>采集参数</span>
                </div>
                <label className="field">
                  <span>期望分辨率</span>
                  <select
                    value={uvcRes}
                    disabled={uvcState === 'starting' || uvcState === 'live'}
                    onChange={(e) => setUvcRes(e.target.value)}
                  >
                    {UVC_RES_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>期望帧率</span>
                  <select
                    value={uvcFps}
                    disabled={uvcState === 'starting' || uvcState === 'live'}
                    onChange={(e) => setUvcFps(Number(e.target.value))}
                  >
                    {UVC_FPS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="field-hint">采集卡不支持所选参数时会自动回退到设备默认值。</p>
                <div className="info-box">
                  <Info size={15} />
                  <div>
                    <b>任天堂 Switch 采集方式</b>
                    <p>
                      Switch 的 USB-C 口输出的是 DP Alt Mode 视频信号，但普通电脑的 USB-C 口只作视频输出、不能直接接收。请走“底座/便携扩展坞 → HDMI → UVC 采集卡 → 电脑”，或使用兼容 Switch 的 USB-C DP 输入 UVC 采集盒。
                    </p>
                  </div>
                </div>
              </section>

              <div className="sidebar-action">
                {uvcState === 'starting' || uvcState === 'live' ? (
                  <button type="button" className="btn danger" onClick={() => void stopUvc()}>
                    <Square size={15} /> 停止采集
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void startUvc()}
                    disabled={!selectedCamera}
                  >
                    <Play size={16} /> 开始预览
                  </button>
                )}
                <p className="action-hint">
                  <Cable size={13} /> HDMI / USB-C DP → UVC 采集卡 · 免驱
                </p>
              </div>
            </>
          )}
        </div>

        <div className="sidebar-footer">
          CastDock v{appInfo?.version || '1.0.1'} · scrcpy 5.2 · Win x64
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <span className={`status-dot ${statusClass}`} />
            <div className="topbar-titles">
              <div className="topbar-title">{topTitle}</div>
              <div className="topbar-sub">{topSub}</div>
            </div>
          </div>
          <div className="topbar-chips">
            {videoInfo.width > 0 && (
              <span className="chip">
                {videoInfo.width} × {videoInfo.height}
              </span>
            )}
            {active && <span className="chip">{stats.fps} FPS</span>}
            {active && mode === 'phone' && (
              <span className="chip">{stats.mbps > 0 ? `${stats.mbps.toFixed(1)} Mbps` : '-- Mbps'}</span>
            )}
            {recording && (
              <span className="chip chip-rec">
                <span className="rec-dot" /> REC {fmtDuration(recSeconds)}
              </span>
            )}
          </div>
        </header>

        <section
          className={`stage${stageFocused && mode === 'phone' && streamingPhone ? ' focused' : ''}`}
          onMouseDown={() => setStageFocused(true)}
        >
          <canvas
            ref={canvasRef}
            className={`stage-canvas${hasFrame ? ' visible' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => finishPointer(e, false)}
            onPointerCancel={(e) => finishPointer(e, true)}
            onContextMenu={(e) => e.preventDefault()}
          />

          {!hasFrame && (
            <div className="placeholder">
              {mode === 'phone' ? (
                phoneState === 'connecting' || (phoneState === 'streaming' && !hasFrame) ? (
                  <div className="placeholder-busy">
                    <Loader2 size={34} className="spin" />
                    <h2>
                      {phoneState === 'streaming'
                        ? '正在接收手机画面…'
                        : phoneMessage || '正在连接设备…'}
                    </h2>
                    <p>
                      {phoneState === 'streaming'
                        ? '设备端编码器正在输出首帧'
                        : '首次连接时请在手机屏幕上点击“允许 USB 调试”'}
                    </p>
                  </div>
                ) : phoneState === 'error' ? (
                  <div className="placeholder-error">
                    <AlertCircle size={36} />
                    <h2>连接失败</h2>
                    <p className="error-text">{phoneMessage}</p>
                    <button
                      type="button"
                      className="btn primary small"
                      onClick={() => void startPhone()}
                    >
                      <RefreshCw size={15} /> 重新连接
                    </button>
                  </div>
                ) : deviceError ? (
                  <div className="placeholder-error">
                    <AlertCircle size={36} />
                    <h2>ADB 组件异常</h2>
                    <p>{deviceError}</p>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => void refreshDevices()}
                    >
                      <RefreshCw size={15} /> 重新检测
                    </button>
                  </div>
                ) : devices.length === 0 ? (
                  <div className="placeholder-guide">
                    <div className="placeholder-icon">
                      <Smartphone size={34} />
                      <span className="link-badge">
                        <Usb size={15} />
                      </span>
                    </div>
                    <h2>连接你的手机，开始有线投屏</h2>
                    <p>用 USB-C 对 USB-C 数据线连接电脑，按下面三步开启调试即可：</p>
                    <ol className="steps">
                      <li>
                        <b>开启开发者选项</b>
                        <span>设置 → 关于手机 → 连续点击“版本号”7 次</span>
                      </li>
                      <li>
                        <b>开启 USB 调试</b>
                        <span>设置 → 系统 → 开发者选项 → 打开“USB 调试”</span>
                      </li>
                      <li>
                        <b>允许调试授权</b>
                        <span>插线后在手机弹窗中点击“允许”（建议勾选始终允许）</span>
                      </li>
                    </ol>
                    <p className="placeholder-note">
                      支持 Android 5.0+ 与 HarmonyOS 4.x；部分小米/华为/荣耀机型需额外开启“USB 调试（安全设置）”以允许鼠标键盘控制。
                    </p>
                  </div>
                ) : (
                  <div className="placeholder-ready">
                    <div className="placeholder-icon soft">
                      <MonitorPlay size={32} />
                    </div>
                    <h2>设备已就绪</h2>
                    <p>
                      已选择 <b>{selectedDevice?.model || '手机'}</b>
                      {selectedDevice?.osLabel ? ` · ${selectedDevice.osLabel}` : ''}，点击左侧“开始投屏”即可采集画面。
                    </p>
                    <div className="shortcut-chips">
                      <span>左键点击 / 拖动</span>
                      <span>滚轮滑动</span>
                      <span>右键 = 返回</span>
                      <span>键盘直接输入</span>
                    </div>
                  </div>
                )
              ) : uvcState === 'starting' || (uvcState === 'live' && !hasFrame) ? (
                <div className="placeholder-busy">
                  <Loader2 size={34} className="spin" />
                  <h2>{uvcState === 'live' ? '正在等待采集卡画面…' : '正在打开采集卡…'}</h2>
                  <p>
                    {uvcState === 'live'
                      ? '请确认 HDMI 信号源已开启并输出画面'
                      : '首次打开时 Windows 可能需要初始化 UVC 驱动'}
                  </p>
                </div>
              ) : uvcState === 'error' ? (
                <div className="placeholder-error">
                  <AlertCircle size={36} />
                  <h2>采集卡打开失败</h2>
                  <p className="error-text">{uvcMessage}</p>
                  <button type="button" className="btn primary small" onClick={() => void startUvc()}>
                    <RefreshCw size={15} /> 重试
                  </button>
                </div>
              ) : cameras.length === 0 ? (
                <div className="placeholder-guide">
                  <div className="placeholder-icon">
                    <Gamepad2 size={34} />
                  </div>
                  <h2>未检测到视频采集设备</h2>
                  <p>Switch 的 USB-C 口输出 DP Alt Mode 视频，但普通电脑的 USB-C 口不能直接接收，需要借助 UVC 采集设备：</p>
                  <ol className="steps">
                    <li>
                      <b>Switch 输出视频</b>
                      <span>放入底座或便携扩展坞走 HDMI，或使用兼容 Switch 的 USB-C DP 采集盒</span>
                    </li>
                    <li>
                      <b>连接 UVC 采集卡</b>
                      <span>HDMI 插入采集卡输入端，采集卡用 USB-C 数据线连接电脑</span>
                    </li>
                    <li>
                      <b>刷新并开始预览</b>
                      <span>插入后会自动识别 UVC 设备（免驱），点击“开始预览”即可</span>
                    </li>
                  </ol>
                  <p className="placeholder-note">
                    常见采集卡（MS2109 / MS2130 等）在 Windows 11 下可免驱使用。Android / HarmonyOS 手机无需采集卡，请使用“手机投屏”模式。
                  </p>
                </div>
              ) : (
                <div className="placeholder-ready">
                  <div className="placeholder-icon soft">
                    <Video size={30} />
                  </div>
                  <h2>采集卡已就绪</h2>
                  <p>
                    已选择 <b>{selectedCameraInfo?.label || 'USB 采集卡'}</b>，点击左侧“开始预览”采集视频画面。
                  </p>
                  <div className="shortcut-chips">
                    <span>UVC 免驱</span>
                    <span>Switch / 相机 / 机顶盒</span>
                    <span>支持录制与截图</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {hasFrame && (
            <div className="stage-hint">
              {mode === 'phone' ? (
                <>
                  <Usb size={13} /> 左键点击/拖动操控 · 滚轮滑动 · 右键=返回 · 键盘可直接输入
                </>
              ) : (
                <>
                  <Video size={13} /> UVC 实时采集 · {videoInfo.width}×{videoInfo.height}
                </>
              )}
            </div>
          )}
        </section>

        <footer className="toolbar">
          <div className="tool-group">
            {mode === 'phone' ? (
              <>
                <ToolButton
                  icon={ArrowLeft}
                  label="返回"
                  title="返回（Esc）"
                  disabled={!streamingPhone || !hasFrame}
                  onClick={sendBack}
                />
                <ToolButton
                  icon={Home}
                  label="主页"
                  disabled={!streamingPhone || !hasFrame}
                  onClick={() => sendKeyWithMeta(KEYCODE.HOME)}
                />
                <ToolButton
                  icon={Layers}
                  label="多任务"
                  disabled={!streamingPhone || !hasFrame}
                  onClick={() => sendKeyWithMeta(KEYCODE.APP_SWITCH)}
                />
                <ToolButton
                  icon={Power}
                  label="电源"
                  disabled={!streamingPhone}
                  onClick={() => sendKeyWithMeta(KEYCODE.POWER)}
                />
                <ToolButton
                  icon={Volume1}
                  label="音量−"
                  disabled={!streamingPhone}
                  onClick={() => sendKeyWithMeta(KEYCODE.VOLUME_DOWN)}
                />
                <ToolButton
                  icon={Volume2}
                  label="音量+"
                  disabled={!streamingPhone}
                  onClick={() => sendKeyWithMeta(KEYCODE.VOLUME_UP)}
                />
                <ToolButton
                  icon={RotateCw}
                  label="旋转"
                  disabled={!streamingPhone}
                  onClick={() => sendControl(encodeEmpty(TYPE_ROTATE_DEVICE))}
                />
                <ToolButton
                  icon={Keyboard}
                  label="文本"
                  disabled={!streamingPhone}
                  onClick={() => setTextModalOpen(true)}
                />
                <ToolButton
                  icon={Camera}
                  label="截图"
                  disabled={!hasFrame}
                  onClick={screenshot}
                />
                <ToolButton
                  icon={Video}
                  label={recording ? '停止录制' : '录制'}
                  danger={recording}
                  active={recording}
                  disabled={!hasFrame && !recording}
                  onClick={() => (recording ? stopRecording() : void startRecording())}
                />
              </>
            ) : (
              <>
                <ToolButton icon={Camera} label="截图" disabled={!hasFrame} onClick={screenshot} />
                <ToolButton
                  icon={Video}
                  label={recording ? '停止录制' : '录制'}
                  danger={recording}
                  active={recording}
                  disabled={!hasFrame && !recording}
                  onClick={() => (recording ? stopRecording() : void startRecording())}
                />
              </>
            )}
          </div>
          <div className="tool-divider" />
          <div className="tool-group">
            <ToolButton
              icon={isFullscreen ? Minimize : Maximize}
              label={isFullscreen ? '退出全屏' : '全屏'}
              title="全屏（F11）"
              onClick={() => void toggleFullscreen()}
            />
            <ToolButton
              icon={Pin}
              label="置顶"
              active={alwaysOnTop}
              onClick={() => void togglePin()}
            />
          </div>
        </footer>
      </main>

      <video ref={videoElRef} className="uvc-video" playsInline muted />

      {toast && (
        <div className={`toast ${toast.kind}`} key={toast.id}>
          {toast.kind === 'error' ? (
            <AlertCircle size={16} />
          ) : toast.kind === 'success' ? (
            <CheckCircle2 size={16} />
          ) : (
            <Info size={16} />
          )}
          <span className="toast-text">{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel}
            </button>
          )}
          <button type="button" className="toast-close" onClick={() => setToast(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      {textModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={() => {
            setTextModalOpen(false);
          }}
        >
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>发送文本到手机</h3>
                <p>将写入手机剪贴板并自动粘贴，请先在手机上点选要输入的文本框</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setTextModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <textarea
              autoFocus
              rows={4}
              value={textValue}
              placeholder="输入或粘贴要发送的文字（支持中文、emoji）"
              onChange={(e) => setTextValue(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  sendTypedText();
                }
              }}
            />
            <div className="modal-foot">
              <span className="modal-hint">Ctrl + Enter 快速发送</span>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setTextModalOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn primary small"
                  onClick={sendTypedText}
                  disabled={!textValue.trim()}
                >
                  <Send size={15} /> 发送到手机
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}