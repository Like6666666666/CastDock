'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../electron/scrcpy-protocol');
const { buildServerCommand } = require('../electron/cast-session');

function buildHeader(ptsAndFlags, size) {
  const b = Buffer.alloc(12);
  b.writeBigUInt64BE(BigInt.asUintN(64, ptsAndFlags), 0);
  b.writeUInt32BE(size, 8);
  return b;
}

test('injectKeycode matches scrcpy byte layout', () => {
  const buf = P.injectKeycode(1, 0x42, 5, 0x41);
  assert.deepEqual(
    [...buf],
    [0x00, 0x01, 0x00, 0x00, 0x00, 0x42, 0x00, 0x00, 0x00, 0x05, 0x00, 0x00, 0x00, 0x41],
  );
});

test('injectText encodes UTF-8 text with 32-bit length', () => {
  const text = '你好, world';
  const buf = P.injectText(text);
  const bytes = Buffer.from(text, 'utf8');
  assert.equal(buf[0], 1);
  assert.equal(buf.readUInt32BE(1), bytes.length);
  assert.equal(buf.subarray(5).toString('utf8'), text);
  assert.equal(buf.length, 5 + bytes.length);
});

test('injectText truncates long text to 300 bytes without splitting UTF-8', () => {
  const buf = P.injectText('中'.repeat(200)); // 600 bytes
  assert.equal(buf[0], 1);
  const len = buf.readUInt32BE(1);
  assert.ok(len <= 300);
  assert.equal(len % 3, 0);
  assert.equal(buf.subarray(5).toString('utf8'), '中'.repeat(len / 3));
});

test('injectTouch matches scrcpy byte layout for DOWN', () => {
  const buf = P.injectTouch(0, 0x1234567887654321n, 100, 200, 1080, 1920, 1, 1, 1);
  assert.equal(buf.length, 32);
  assert.deepEqual(
    [...buf],
    [
      0x02, 0x00, 0x12, 0x34, 0x56, 0x78, 0x87, 0x65, 0x43, 0x21,
      0x00, 0x00, 0x00, 0x64, 0x00, 0x00, 0x00, 0xc8,
      0x04, 0x38, 0x07, 0x80,
      0xff, 0xff,
      0x00, 0x00, 0x00, 0x01,
      0x00, 0x00, 0x00, 0x01,
    ],
  );
});

test('injectTouch mouse id is all-ones (uint64 -1)', () => {
  const buf = P.injectTouch(2, 'mouse', 10, 20, 1080, 1920, 1, 0, 1);
  assert.deepEqual([...buf.subarray(2, 10)], [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  assert.equal(buf[1], 2);
});

test('injectTouch UP uses zero pressure', () => {
  const buf = P.injectTouch(1, 'mouse', 10, 20, 1080, 1920, 0, 0, 0);
  assert.equal(buf.readUInt16BE(22), 0);
});

test('injectScroll matches scrcpy fixed-point encoding', () => {
  const buf = P.injectScroll(260, 1026, 1080, 1920, 16, -16, 1);
  assert.equal(buf.length, 21);
  assert.deepEqual(
    [...buf],
    [
      0x03,
      0x00, 0x00, 0x01, 0x04, 0x00, 0x00, 0x04, 0x02,
      0x04, 0x38, 0x07, 0x80,
      0x7f, 0xff,
      0x80, 0x00,
      0x00, 0x00, 0x00, 0x01,
    ],
  );
});

test('injectScroll clamps out-of-range values', () => {
  const buf = P.injectScroll(0, 0, 100, 100, 100, -100, 0);
  assert.equal(buf.readInt16BE(13), 32767);
  assert.equal(buf.readInt16BE(15), -32768);
});

test('simple control messages encode correctly', () => {
  assert.deepEqual([...P.backOrScreenOn(1)], [0x04, 0x01]);
  assert.deepEqual([...P.emptyMessage(P.TYPE_ROTATE_DEVICE)], [0x0b]);
  assert.deepEqual([...P.emptyMessage(P.TYPE_RESET_VIDEO)], [0x11]);
  assert.deepEqual([...P.setDisplayPower(true)], [0x0a, 0x01]);
  assert.deepEqual([...P.getClipboard(1)], [0x08, 0x01]);
});

test('setClipboard encodes sequence, paste flag and text', () => {
  const buf = P.setClipboard(0x0102030405060708n, 'hello', true);
  assert.deepEqual(
    [...buf],
    [
      0x09,
      0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
      0x01,
      0x00, 0x00, 0x00, 0x05,
      0x68, 0x65, 0x6c, 0x6c, 0x6f,
    ],
  );
});

test('VideoStreamParser parses split stream: meta, session, config, key, delta', () => {
  const events = [];
  const parser = new P.VideoStreamParser((e) => events.push(e));

  const name = Buffer.alloc(64);
  name.write('Pixel 8 Pro', 0, 'utf8');
  const codec = Buffer.from('h264', 'latin1');
  const session = Buffer.alloc(12);
  session.writeUInt32BE(0x80000000, 0);
  session.writeUInt32BE(1080, 4);
  session.writeUInt32BE(2400, 8);

  const configData = Buffer.from([0, 0, 0, 1, 0x67, 0x64, 0x00, 0x28, 0x11, 0x22, 0, 0, 0, 1, 0x68, 0xce]);
  const keyData = Buffer.from([0, 0, 0, 1, 0x65, 0x88, 0x99]);
  const deltaData = Buffer.from([0, 0, 0, 1, 0x41, 0xaa, 0xbb]);

  const cfgFlag = 1n << 62n;
  const keyFlag = 1n << 61n;
  const stream = Buffer.concat([
    name,
    codec,
    session,
    buildHeader(cfgFlag, configData.length),
    configData,
    buildHeader(keyFlag | 123456n, keyData.length),
    keyData,
    buildHeader(7n, deltaData.length),
    deltaData,
  ]);

  // Feed in awkward chunks to simulate TCP fragmentation.
  for (let i = 0; i < stream.length; i += 5) {
    parser.feed(stream.subarray(i, i + 5));
  }

  assert.equal(events[0].type, 'meta');
  assert.equal(events[0].deviceName, 'Pixel 8 Pro');
  assert.equal(events[0].codec, 'h264');
  assert.equal(events[1].type, 'session');
  assert.equal(events[1].width, 1080);
  assert.equal(events[1].height, 2400);
  assert.equal(events[2].type, 'frame');
  assert.equal(events[2].config, true);
  assert.equal(events[2].keyFrame, false);
  assert.equal(events[2].data.compare(configData), 0);
  assert.equal(events[3].type, 'frame');
  assert.equal(events[3].config, false);
  assert.equal(events[3].keyFrame, true);
  assert.equal(events[3].pts, 123456);
  assert.equal(events[3].data.compare(keyData), 0);
  assert.equal(events[4].type, 'frame');
  assert.equal(events[4].keyFrame, false);
  assert.equal(events[4].config, false);
  assert.equal(events[4].pts, 7);
  assert.equal(events[4].data.compare(deltaData), 0);
});

test('VideoStreamParser handles multiple packets in one chunk', () => {
  const events = [];
  const parser = new P.VideoStreamParser((e) => events.push(e));
  const name = Buffer.alloc(64);
  name.write('HarmonyOS Phone', 0, 'utf8');
  const session = Buffer.alloc(12);
  session.writeUInt32BE(0x80000000, 0);
  session.writeUInt32BE(720, 4);
  session.writeUInt32BE(1600, 8);
  const payload = Buffer.from([1, 2, 3, 4]);
  const stream = Buffer.concat([
    name,
    Buffer.from('h264'),
    session,
    buildHeader(5n, payload.length),
    payload,
  ]);
  parser.feed(stream);
  assert.equal(events.length, 3);
  assert.equal(events[2].data.compare(payload), 0);
});

test('VideoStreamParser reports unsupported codec', () => {
  const events = [];
  const parser = new P.VideoStreamParser((e) => events.push(e));
  const name = Buffer.alloc(64);
  name.write('Phone', 0, 'utf8');
  parser.feed(Buffer.concat([name, Buffer.from('h265')]));
  assert.equal(events[0].type, 'meta');
  assert.equal(events[1].type, 'error');
  assert.match(events[1].message, /h265/);
});

test('parseAdbDevices parses adb devices -l output', () => {
  const out = [
    'List of devices attached',
    'R5CT123456A            device product:SM-S9180 model:SM_S9180 device:dm1q transport_id:3',
    'HUAWEI-ALN-AL00        device usb:1-2 product:ALN-AL00 model:ALN_AL00 device:HWALN transport_id:4',
    'ABC123                 unauthorized transport_id:5',
    'OFFLINE1               offline transport_id:6',
    '',
  ].join('\n');
  const devices = P.parseAdbDevices(out);
  assert.equal(devices.length, 4);
  assert.equal(devices[0].serial, 'R5CT123456A');
  assert.equal(devices[0].state, 'device');
  assert.equal(devices[0].model, 'SM S9180');
  assert.equal(devices[0].transportId, '3');
  assert.equal(devices[1].model, 'ALN AL00');
  assert.equal(devices[2].state, 'unauthorized');
  assert.equal(devices[3].state, 'offline');
});

test('describeOs identifies HarmonyOS 4.x and Android', () => {
  const harmony = P.describeOs({
    'ro.product.model': 'ALN-AL00',
    'ro.product.manufacturer': 'HUAWEI',
    'ro.build.version.release': '12',
    'ro.build.version.sdk': '31',
    'ro.build.version.emui': 'EmotionUI_14.0.0',
    'hw_sc.build.platform.version': '4.2.0.168',
  });
  assert.equal(harmony.osFamily, 'HarmonyOS');
  assert.equal(harmony.osLabel, 'HarmonyOS 4.x');

  const emuiOnly = P.describeOs({
    'ro.product.model': 'Mate 60 Pro',
    'ro.product.manufacturer': 'HUAWEI',
    'ro.build.version.emui': 'EmotionUI_14.0.0',
    'ro.build.version.release': '12',
  });
  assert.equal(emuiOnly.osFamily, 'HarmonyOS');
  assert.equal(emuiOnly.osLabel, 'HarmonyOS 4.x');

  const android = P.describeOs({
    'ro.product.model': 'Pixel 8',
    'ro.product.manufacturer': 'Google',
    'ro.build.version.release': '14',
    'ro.build.version.sdk': '34',
  });
  assert.equal(android.osFamily, 'Android');
  assert.equal(android.osLabel, 'Android 14');
});

test('buildServerCommand includes required scrcpy 5.2 options', () => {
  const cmd = buildServerCommand({ scidHex: '0a1b2c3d', maxSize: 1920, maxFps: 60, bitRate: 8000000 });
  assert.match(cmd, /^CLASSPATH=\/data\/local\/tmp\/scrcpy-server\.jar app_process \/ com\.genymobile\.scrcpy\.Server 5\.2 /);
  assert.match(cmd, /scid=0a1b2c3d/);
  assert.match(cmd, /tunnel_forward=true/);
  assert.match(cmd, /video_codec=h264/);
  assert.match(cmd, /audio=false/);
  assert.match(cmd, /control=true/);
  assert.match(cmd, /max_size=1920/);
  assert.match(cmd, /max_fps=60/);
  assert.match(cmd, /video_bit_rate=8000000/);
  // Original resolution setting omits max_size.
  const cmd2 = buildServerCommand({ scidHex: '00000001', maxSize: 0, maxFps: 30, bitRate: 4000000 });
  assert.doesNotMatch(cmd2, /max_size=/);
});