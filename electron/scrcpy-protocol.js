'use strict';

/**
 * scrcpy 5.2 wire protocol helpers (video stream parser + control message encoder).
 * Reference: https://github.com/Genymobile/scrcpy/blob/v5.2/doc/develop.md
 */

const SCRCPY_VERSION = '5.2';
const DEVICE_SERVER_PATH = '/data/local/tmp/scrcpy-server.jar';

// Android MotionEvent actions
const ACTION_DOWN = 0;
const ACTION_UP = 1;
const ACTION_MOVE = 2;
const ACTION_CANCEL = 3;
const ACTION_OUTSIDE = 4;
const ACTION_POINTER_DOWN = 5;
const ACTION_POINTER_UP = 6;
const ACTION_HOVER_MOVE = 7;
const ACTION_SCROLL = 8;

// Android KeyEvent actions
const KEY_ACTION_DOWN = 0;
const KEY_ACTION_UP = 1;

// scrcpy well-known pointer ids
const POINTER_MOUSE = 0xffffffffffffffffn; // -1 as uint64
const POINTER_GENERIC_FINGER = 0xfffffffffffffffen; // -2
const POINTER_VIRTUAL_FINGER = 0xfffffffffffffffdn; // -3

// Android MotionEvent button masks
const BUTTON_PRIMARY = 1;
const BUTTON_SECONDARY = 2;
const BUTTON_TERTIARY = 4;
const BUTTON_FORWARD = 8;
const BUTTON_BACK = 16;

// Control message types
const TYPE_INJECT_KEYCODE = 0;
const TYPE_INJECT_TEXT = 1;
const TYPE_INJECT_TOUCH_EVENT = 2;
const TYPE_INJECT_SCROLL_EVENT = 3;
const TYPE_BACK_OR_SCREEN_ON = 4;
const TYPE_EXPAND_NOTIFICATION_PANEL = 5;
const TYPE_EXPAND_SETTINGS_PANEL = 6;
const TYPE_COLLAPSE_PANELS = 7;
const TYPE_GET_CLIPBOARD = 8;
const TYPE_SET_CLIPBOARD = 9;
const TYPE_SET_DISPLAY_POWER = 10;
const TYPE_ROTATE_DEVICE = 11;
const TYPE_RESET_VIDEO = 17;

const MAX_INJECT_TEXT_BYTES = 300;
const MAX_CLIPBOARD_BYTES = (1 << 18) - 14;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/** Truncate a string to at most maxBytes of valid UTF-8 without splitting a code point. */
function truncateUtf8(str, maxBytes) {
  const buf = Buffer.from(String(str ?? ''), 'utf8');
  if (buf.length <= maxBytes) return buf;
  let end = maxBytes;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
  return buf.subarray(0, end);
}

function pressureToU16(p) {
  return clamp(Math.round((Number(p) || 0) * 65535), 0, 65535);
}

function toI16Fixed(v) {
  return clamp(Math.round(clamp(Number(v) || 0, -1, 1) * 32768), -32768, 32767);
}

// ---------------------------------------------------------------------------
// Video stream parser
// ---------------------------------------------------------------------------

/**
 * Parses the scrcpy video socket after the leading dummy byte has been consumed.
 * Expected stream: 64-byte device name, 4-byte codec id, then 12-byte session /
 * media packet headers followed by payloads.
 */
class VideoStreamParser {
  constructor(onEvent, options = {}) {
    this.onEvent = onEvent;
    this.buf = Buffer.alloc(0);
    // When skipMeta is true the caller already consumed the 64-byte device
    // name and 4-byte codec id from the stream during the handshake.
    this.state = options.skipMeta ? 'packets' : 'deviceName';
    this.deviceName = '';
    this.codec = '';
  }

  feed(chunk) {
    if (!chunk || chunk.length === 0 || this.state === 'dead') return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : Buffer.from(chunk);
    this._drain();
  }

  _drain() {
    for (;;) {
      if (this.state === 'deviceName') {
        if (this.buf.length < 64) return;
        const raw = this.buf.subarray(0, 64);
        const end = raw.indexOf(0);
        this.deviceName = raw.subarray(0, end === -1 ? 64 : end).toString('utf8');
        this.buf = this.buf.subarray(64);
        this.state = 'codec';
      } else if (this.state === 'codec') {
        if (this.buf.length < 4) return;
        const code = this.buf.subarray(0, 4);
        this.buf = this.buf.subarray(4);
        // code 0/1 means the stream was explicitly disabled / configuration error.
        if (code[0] === 0 && code[1] === 0 && code[2] === 0) {
          this.state = 'dead';
          this.onEvent({
            type: 'error',
            message: code[3] === 1 ? '设备拒绝了投屏请求（配置错误）' : '设备端已停止视频流',
          });
          return;
        }
        this.codec = code.toString('latin1');
        this.state = 'packets';
        this.onEvent({ type: 'meta', deviceName: this.deviceName, codec: this.codec });
        if (this.codec !== 'h264') {
          this.state = 'dead';
          this.onEvent({ type: 'error', message: `不支持的视频编码：${this.codec}` });
          return;
        }
      } else if (this.state === 'packets') {
        if (this.buf.length < 12) return;
        const h = this.buf;
        const first = h[0];
        if (first & 0x80) {
          // Session packet: [1 bit flag][31 bits padding (bit0 = clientResized)][w u32][h u32]
          const width = h.readUInt32BE(4);
          const height = h.readUInt32BE(8);
          const clientResized = (first & 1) === 1;
          this.buf = this.buf.subarray(12);
          if (width <= 0 || height <= 0 || width > 16384 || height > 16384) {
            this.onEvent({ type: 'error', message: '设备返回了异常的画面尺寸' });
            continue;
          }
          this.onEvent({ type: 'session', width, height, clientResized });
        } else {
          // Media packet: flags in the top 3 bits of the 61-bit PTS field.
          const config = (first & 0x40) !== 0;
          const keyFrame = (first & 0x20) !== 0;
          const ptsHigh = h.readUInt32BE(0) & 0x1fffffff;
          const ptsLow = h.readUInt32BE(4);
          const pts = ptsHigh * 0x100000000 + ptsLow;
          const size = h.readUInt32BE(8);
          if (size > 64 * 1024 * 1024) {
            this.state = 'dead';
            this.onEvent({ type: 'error', message: '视频包大小异常，连接已中断' });
            return;
          }
          if (this.buf.length < 12 + size) return;
          const data = Buffer.from(this.buf.subarray(12, 12 + size));
          this.buf = this.buf.subarray(12 + size);
          this.onEvent({ type: 'frame', config, keyFrame, pts, data });
        }
      } else {
        return;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Control message encoders
// ---------------------------------------------------------------------------

function injectKeycode(action, keycode, repeat = 0, metaState = 0) {
  const b = Buffer.alloc(14);
  b[0] = TYPE_INJECT_KEYCODE;
  b[1] = action & 0xff;
  b.writeUInt32BE(keycode >>> 0, 2);
  b.writeUInt32BE(repeat >>> 0, 6);
  b.writeUInt32BE(metaState >>> 0, 10);
  return b;
}

function injectText(text) {
  const t = truncateUtf8(text, MAX_INJECT_TEXT_BYTES);
  const b = Buffer.alloc(5 + t.length);
  b[0] = TYPE_INJECT_TEXT;
  b.writeUInt32BE(t.length, 1);
  t.copy(b, 5);
  return b;
}

function writePosition(buf, offset, x, y, screenW, screenH) {
  buf.writeUInt32BE(clamp(Math.round(Number(x) || 0), 0, 0xffffffff), offset);
  buf.writeUInt32BE(clamp(Math.round(Number(y) || 0), 0, 0xffffffff), offset + 4);
  buf.writeUInt16BE(clamp(Math.round(Number(screenW) || 0), 0, 0xffff), offset + 8);
  buf.writeUInt16BE(clamp(Math.round(Number(screenH) || 0), 0, 0xffff), offset + 10);
}

function injectTouch(action, pointerId, x, y, screenW, screenH, pressure, actionButton, buttons) {
  let id;
  if (pointerId === 'mouse') id = POINTER_MOUSE;
  else if (pointerId === 'finger') id = POINTER_GENERIC_FINGER;
  else if (typeof pointerId === 'bigint') id = BigInt.asUintN(64, pointerId);
  else id = BigInt.asUintN(64, BigInt(pointerId ?? 0));

  const b = Buffer.alloc(32);
  b[0] = TYPE_INJECT_TOUCH_EVENT;
  b[1] = action & 0xff;
  b.writeBigUInt64BE(id, 2);
  writePosition(b, 10, x, y, screenW, screenH);
  b.writeUInt16BE(pressureToU16(pressure), 22);
  b.writeUInt32BE((actionButton ?? 0) >>> 0, 24);
  b.writeUInt32BE((buttons ?? 0) >>> 0, 28);
  return b;
}

function injectScroll(x, y, screenW, screenH, hScroll, vScroll, buttons = 0) {
  const b = Buffer.alloc(21);
  b[0] = TYPE_INJECT_SCROLL_EVENT;
  writePosition(b, 1, x, y, screenW, screenH);
  b.writeInt16BE(toI16Fixed((Number(hScroll) || 0) / 16), 13);
  b.writeInt16BE(toI16Fixed((Number(vScroll) || 0) / 16), 15);
  b.writeUInt32BE((buttons ?? 0) >>> 0, 17);
  return b;
}

function backOrScreenOn(action) {
  return Buffer.from([TYPE_BACK_OR_SCREEN_ON, action & 0xff]);
}

function getClipboard(copyKey = 0) {
  return Buffer.from([TYPE_GET_CLIPBOARD, copyKey & 0xff]);
}

function setClipboard(sequence, text, paste = true) {
  const t = truncateUtf8(text, MAX_CLIPBOARD_BYTES);
  const b = Buffer.alloc(14 + t.length);
  b[0] = TYPE_SET_CLIPBOARD;
  b.writeBigUInt64BE(BigInt.asUintN(64, BigInt(sequence ?? 0)), 1);
  b[9] = paste ? 1 : 0;
  b.writeUInt32BE(t.length, 10);
  t.copy(b, 14);
  return b;
}

function setDisplayPower(on) {
  return Buffer.from([TYPE_SET_DISPLAY_POWER, on ? 1 : 0]);
}

function emptyMessage(type) {
  return Buffer.from([type & 0xff]);
}

// ---------------------------------------------------------------------------
// ADB output parsing
// ---------------------------------------------------------------------------

/** Parse `adb devices -l` output into raw device entries. */
function parseAdbDevices(output) {
  const devices = [];
  const lines = String(output || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('List of devices') || trimmed.startsWith('*')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    const [serial, state, ...rest] = parts;
    const entry = { serial, state, model: '', product: '', device: '', transportId: '' };
    for (const kv of rest) {
      const idx = kv.indexOf(':');
      if (idx <= 0) continue;
      const key = kv.slice(0, idx);
      const value = kv.slice(idx + 1);
      if (key === 'model') entry.model = value.replace(/_/g, ' ');
      else if (key === 'product') entry.product = value;
      else if (key === 'device') entry.device = value;
      else if (key === 'transport_id') entry.transportId = value;
    }
    devices.push(entry);
  }
  return devices;
}

const PROP_KEYS = [
  'ro.product.model',
  'ro.product.manufacturer',
  'ro.build.version.release',
  'ro.build.version.sdk',
  'ro.build.version.emui',
  'hw_sc.build.platform.version',
  'ro.build.version.harmony',
  'ro.build.harmony.version',
];

function buildGetpropCommand() {
  return PROP_KEYS.map((k) => `getprop ${k}`).join('; echo @@CASTDOCK_PROP@@; ');
}

function parseGetpropOutput(output) {
  const chunks = String(output || '').split(/@@CASTDOCK_PROP@@\r?\n?/);
  const props = {};
  PROP_KEYS.forEach((key, i) => {
    props[key] = (chunks[i] || '').trim();
  });
  return props;
}

/** Derive a friendly OS label (Android xx / HarmonyOS 4.x) from device props. */
function describeOs(props, fallbackModel) {
  const p = props || {};
  const platform = (p['hw_sc.build.platform.version'] || '').trim();
  const harmony = (p['ro.build.version.harmony'] || p['ro.build.harmony.version'] || '').trim();
  const emui = (p['ro.build.version.emui'] || '').trim();
  const release = (p['ro.build.version.release'] || '').trim();
  const sdk = (p['ro.build.version.sdk'] || '').trim();

  let family = 'Android';
  let osLabel = release ? `Android ${release}` : 'Android';
  if (platform || harmony || /emotion|emui|harmony/i.test(emui)) {
    family = 'HarmonyOS';
    let major = '';
    const src = platform || harmony;
    if (src) {
      const m = src.match(/^(\d+)/);
      if (m) major = m[1];
    }
    if (!major && emui) {
      const m = emui.match(/(\d+)/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 14) major = '4';
        else if (n === 13) major = '3';
      }
    }
    osLabel = major ? `HarmonyOS ${major}.x` : 'HarmonyOS';
  }

  return {
    osFamily: family,
    osLabel,
    androidVersion: release,
    sdk,
    manufacturer: (p['ro.product.manufacturer'] || '').trim(),
    model: (p['ro.product.model'] || fallbackModel || '').trim(),
  };
}

module.exports = {
  SCRCPY_VERSION,
  DEVICE_SERVER_PATH,
  ACTION_DOWN,
  ACTION_UP,
  ACTION_MOVE,
  ACTION_CANCEL,
  ACTION_HOVER_MOVE,
  ACTION_SCROLL,
  KEY_ACTION_DOWN,
  KEY_ACTION_UP,
  POINTER_MOUSE,
  POINTER_GENERIC_FINGER,
  POINTER_VIRTUAL_FINGER,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  BUTTON_TERTIARY,
  BUTTON_FORWARD,
  BUTTON_BACK,
  TYPE_INJECT_KEYCODE,
  TYPE_INJECT_TEXT,
  TYPE_INJECT_TOUCH_EVENT,
  TYPE_INJECT_SCROLL_EVENT,
  TYPE_BACK_OR_SCREEN_ON,
  TYPE_EXPAND_NOTIFICATION_PANEL,
  TYPE_EXPAND_SETTINGS_PANEL,
  TYPE_COLLAPSE_PANELS,
  TYPE_GET_CLIPBOARD,
  TYPE_SET_CLIPBOARD,
  TYPE_SET_DISPLAY_POWER,
  TYPE_ROTATE_DEVICE,
  TYPE_RESET_VIDEO,
  VideoStreamParser,
  truncateUtf8,
  injectKeycode,
  injectText,
  injectTouch,
  injectScroll,
  backOrScreenOn,
  getClipboard,
  setClipboard,
  setDisplayPower,
  emptyMessage,
  parseAdbDevices,
  buildGetpropCommand,
  parseGetpropOutput,
  describeOs,
};