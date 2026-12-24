'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CastSession } = require('../electron/cast-session');

const FAKE_ADB = `#!/usr/bin/env node
const fs = require('fs');
const net = require('net');
const path = require('path');
const args = process.argv.slice(2);
const portFile = path.join(__dirname, 'port');
if (args.includes('push')) process.exit(0);
const fi = args.indexOf('forward');
if (fi !== -1) {
  const rest = args.slice(fi + 1);
  if (rest[0] === '--remove') process.exit(0);
  const m = /^tcp:(\\d+)$/.exec(rest[0] || '');
  if (m) fs.writeFileSync(portFile, m[1]);
  process.exit(0);
}
if (args.includes('shell')) {
  const port = Number(fs.readFileSync(portFile, 'utf8'));
  let video = null;
  let count = 0;
  const server = net.createServer((sock) => {
    const idx = count++;
    sock.on('error', () => {});
    if (idx === 0) {
      video = sock;
      sock.write(Buffer.from([0])); // dummy byte
    } else if (idx === 1) {
      // Emulate scrcpy 5.2 DesktopConnection.open(): metadata is only sent
      // after the control socket has been accepted.
      const name = Buffer.alloc(64);
      name.write('Mock-Harmony-Phone', 'utf8');
      const codec = Buffer.from('h264');
      const sess = Buffer.alloc(12);
      sess.writeUInt32BE(0x80000000, 0);
      sess.writeUInt32BE(1920, 4);
      sess.writeUInt32BE(1080, 8);
      video.write(Buffer.concat([name, codec, sess]));
    }
  });
  server.listen(port, '127.0.0.1');
  process.on('SIGTERM', () => {
    try { server.close(); } catch {}
    process.exit(0);
  });
  setInterval(() => {}, 1000);
  return;
}
process.exit(0);
`;

test(
  'CastSession opens the control socket before waiting for scrcpy metadata',
  { skip: process.platform === 'win32' ? 'mock adb uses a POSIX shebang script' : false },
  async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'castdock-session-test-'));
    const adbPath = path.join(dir, 'adb');
    const jarPath = path.join(dir, 'scrcpy-server.jar');
    await fs.promises.writeFile(adbPath, FAKE_ADB, { mode: 0o755 });
    await fs.promises.writeFile(jarPath, 'mock-jar');

    const session = new CastSession({
      adbPath,
      serverJarPath: jarPath,
      serial: 'mock-serial',
      settings: { maxSize: 1920, maxFps: 60, bitRate: 8_000_000 },
    });
    const events = [];
    session.on('event', (evt) => events.push(evt));

    try {
      await session.start();
      assert.ok(
        events.some((e) => e.type === 'meta' && e.deviceName === 'Mock-Harmony-Phone'),
        'device metadata should be received',
      );
      assert.ok(
        events.some((e) => e.type === 'session' && e.width === 1920 && e.height === 1080),
        'session resolution should be parsed',
      );
      assert.ok(
        events.some((e) => e.type === 'state' && e.state === 'streaming'),
        'session should reach streaming state',
      );
    } finally {
      session.stop('test-cleanup');
      await new Promise((r) => setTimeout(r, 250));
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  },
);