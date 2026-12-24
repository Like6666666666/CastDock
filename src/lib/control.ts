/**
 * Renderer-side scrcpy 5.2 control message encoders.
 * Mirrors electron/scrcpy-protocol.js (covered by unit tests on the main-process copy).
 */

export const ACTION_DOWN = 0;
export const ACTION_UP = 1;
export const ACTION_MOVE = 2;

export const KEY_ACTION_DOWN = 0;
export const KEY_ACTION_UP = 1;

export const META_SHIFT_ON = 0x1;
export const META_ALT_ON = 0x2;
export const META_CTRL_ON = 0x1000;
export const META_META_ON = 0x10000;

export const KEYCODE = {
  HOME: 3,
  BACK: 4,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  POWER: 26,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
  A: 29,
  C: 31,
  S: 47,
  V: 50,
  X: 52,
  Z: 54,
  TAB: 61,
  SPACE: 62,
  ENTER: 66,
  DEL: 67,
  PAGE_UP: 92,
  PAGE_DOWN: 93,
  ESCAPE: 111,
  FORWARD_DEL: 112,
  MOVE_HOME: 122,
  MOVE_END: 123,
  APP_SWITCH: 187,
} as const;

export const TYPE_INJECT_TEXT = 1;
export const TYPE_BACK_OR_SCREEN_ON = 4;
export const TYPE_ROTATE_DEVICE = 11;
export const TYPE_RESET_VIDEO = 17;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function utf8Truncate(str: string, maxBytes: number): Uint8Array {
  const full = new TextEncoder().encode(String(str ?? ''));
  if (full.length <= maxBytes) return full;
  let end = maxBytes;
  while (end > 0 && (full[end] & 0xc0) === 0x80) end--;
  return full.subarray(0, end);
}

export function encodeKeycode(
  action: number,
  keycode: number,
  repeat = 0,
  metaState = 0,
): Uint8Array {
  const buf = new Uint8Array(14);
  const view = new DataView(buf.buffer);
  buf[0] = 0;
  buf[1] = action & 0xff;
  view.setUint32(2, keycode >>> 0, false);
  view.setUint32(6, repeat >>> 0, false);
  view.setUint32(10, metaState >>> 0, false);
  return buf;
}

export function encodeText(text: string): Uint8Array {
  const t = utf8Truncate(text, 300);
  const buf = new Uint8Array(5 + t.length);
  const view = new DataView(buf.buffer);
  buf[0] = TYPE_INJECT_TEXT;
  view.setUint32(1, t.length, false);
  buf.set(t, 5);
  return buf;
}

function writePosition(
  view: DataView,
  offset: number,
  x: number,
  y: number,
  screenW: number,
  screenH: number,
) {
  view.setUint32(offset, clamp(Math.round(x), 0, 0xffffffff), false);
  view.setUint32(offset + 4, clamp(Math.round(y), 0, 0xffffffff), false);
  view.setUint16(offset + 8, clamp(Math.round(screenW), 0, 0xffff), false);
  view.setUint16(offset + 10, clamp(Math.round(screenH), 0, 0xffff), false);
}

/** Mouse pointer id = uint64(-1) */
export function encodeTouch(
  action: number,
  x: number,
  y: number,
  screenW: number,
  screenH: number,
  pressure: number,
  actionButton: number,
  buttons: number,
): Uint8Array {
  const buf = new Uint8Array(32);
  const view = new DataView(buf.buffer);
  buf[0] = 2;
  buf[1] = action & 0xff;
  view.setBigUint64(2, 0xffffffffffffffffn, false);
  writePosition(view, 10, x, y, screenW, screenH);
  view.setUint16(22, clamp(Math.round(pressure * 65535), 0, 65535), false);
  view.setUint32(24, actionButton >>> 0, false);
  view.setUint32(28, buttons >>> 0, false);
  return buf;
}

function toI16Fixed(v: number): number {
  return clamp(Math.round(clamp(v, -1, 1) * 32768), -32768, 32767);
}

export function encodeScroll(
  x: number,
  y: number,
  screenW: number,
  screenH: number,
  hScroll: number,
  vScroll: number,
  buttons = 0,
): Uint8Array {
  const buf = new Uint8Array(21);
  const view = new DataView(buf.buffer);
  buf[0] = 3;
  writePosition(view, 1, x, y, screenW, screenH);
  view.setInt16(13, toI16Fixed(hScroll / 16), false);
  view.setInt16(15, toI16Fixed(vScroll / 16), false);
  view.setUint32(17, buttons >>> 0, false);
  return buf;
}

export function encodeBackOrScreenOn(action: number): Uint8Array {
  return new Uint8Array([TYPE_BACK_OR_SCREEN_ON, action & 0xff]);
}

export function encodeEmpty(type: number): Uint8Array {
  return new Uint8Array([type & 0xff]);
}

export function encodeSetClipboard(sequence: bigint, text: string, paste = true): Uint8Array {
  const t = utf8Truncate(text, (1 << 18) - 14);
  const buf = new Uint8Array(14 + t.length);
  const view = new DataView(buf.buffer);
  buf[0] = 9;
  view.setBigUint64(1, sequence & 0xffffffffffffffffn, false);
  buf[9] = paste ? 1 : 0;
  view.setUint32(10, t.length, false);
  buf.set(t, 14);
  return buf;
}