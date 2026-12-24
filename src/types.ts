export interface DeviceInfo {
  serial: string;
  state: string;
  model: string;
  product?: string;
  device?: string;
  osFamily: 'Android' | 'HarmonyOS';
  osLabel: string;
  androidVersion: string;
  sdk: string;
  manufacturer: string;
  unauthorized?: boolean;
}

export interface CastSettings {
  maxSize: number;
  maxFps: number;
  bitRate: number;
}

export type CastState =
  | 'preparing'
  | 'pushing'
  | 'forwarding'
  | 'starting'
  | 'handshaking'
  | 'streaming'
  | 'error';

export type CastEvent =
  | { type: 'state'; state: CastState; message: string }
  | { type: 'meta'; deviceName: string; codec: string }
  | { type: 'session'; width: number; height: number }
  | {
      type: 'frame';
      config: boolean;
      keyFrame: boolean;
      pts: number;
      data: Uint8Array;
    }
  | { type: 'error'; message: string }
  | { type: 'closed'; reason: string; message?: string };

export interface AppInfo {
  version: string;
  electron: string;
  chrome: string;
  platform: string;
  recordingsDir: string;
  adbPresent: boolean;
  scrcpyServerPresent: boolean;
}

export interface SaveFileResult {
  ok: boolean;
  path?: string;
  canceled?: boolean;
  error?: string;
}

export interface CameraInfo {
  deviceId: string;
  label: string;
}

export interface RecordingFinishPayload {
  id: string;
  defaultName?: string;
  filters?: { name: string; extensions: string[] }[];
  subdir?: string;
  discard?: boolean;
}

export interface CastDockApi {
  getAppInfo: () => Promise<AppInfo>;
  listDevices: () => Promise<{ ok: boolean; error?: string; devices: DeviceInfo[] }>;
  startCast: (serial: string, settings: CastSettings) => Promise<{ ok: boolean; error?: string }>;
  stopCast: () => Promise<{ ok: boolean }>;
  sendControl: (bytes: Uint8Array) => void;
  onCastEvent: (cb: (evt: CastEvent) => void) => () => void;
  saveFile: (payload: {
    defaultName: string;
    data: ArrayBuffer;
    filters?: { name: string; extensions: string[] }[];
    subdir?: string;
  }) => Promise<SaveFileResult>;
  beginRecording: () => Promise<{ ok: boolean; id?: string; error?: string }>;
  writeRecordingChunk: (id: string, data: ArrayBuffer) => Promise<{ ok: boolean; bytes?: number; error?: string }>;
  finishRecording: (payload: RecordingFinishPayload) => Promise<SaveFileResult>;
  showItemInFolder: (path: string) => void;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
}

declare global {
  interface Window {
    castdock: CastDockApi;
  }
}

export {};