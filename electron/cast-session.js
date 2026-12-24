'use strict';

const { EventEmitter } = require('events');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const { spawn } = require('child_process');
const { runAdb, friendlyAdbError } = require('./adb');
const {
  SCRCPY_VERSION,
  DEVICE_SERVER_PATH,
  VideoStreamParser,
} = require('./scrcpy-protocol');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function clampInt(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function connectTcp(port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      sock.destroy();
      reject(new Error('connect timeout'));
    }, timeoutMs);
    const onError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    sock.once('error', onError);
    sock.once('connect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.removeListener('error', onError);
      sock.pause();
      resolve(sock);
    });
  });
}

/**
 * Buffered reader over a paused/resumed TCP socket. Allows reading a fixed
 * number of bytes with a timeout, then detaching cleanly so the remaining
 * stream can be consumed by VideoStreamParser.
 */
class SocketReader {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.waiter = null;
    this.ended = false;
    this.error = null;
    this._onData = (d) => {
      this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
      this._check();
    };
    this._onEnd = () => {
      this.ended = true;
      this._fail(new Error('连接已关闭'));
    };
    this._onError = (e) => {
      this.error = e;
      this._fail(e);
    };
    socket.on('data', this._onData);
    socket.on('end', this._onEnd);
    socket.on('close', this._onEnd);
    socket.on('error', this._onError);
    socket.resume();
  }

  _check() {
    if (this.waiter && this.buf.length >= this.waiter.n) {
      const w = this.waiter;
      this.waiter = null;
      clearTimeout(w.timer);
      w.resolve(this.consume(w.n));
    }
  }

  _fail(err) {
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      clearTimeout(w.timer);
      w.reject(err);
    }
  }

  consume(n) {
    const out = Buffer.from(this.buf.subarray(0, n));
    this.buf = this.buf.subarray(n);
    return out;
  }

  readExactly(n, timeoutMs = 1500) {
    if (this.buf.length >= n) return Promise.resolve(this.consume(n));
    if (this.ended) return Promise.reject(new Error('连接已关闭'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter) this.waiter = null;
        reject(new Error('读取超时'));
      }, timeoutMs);
      this.waiter = { n, resolve, reject, timer };
      this._check();
    });
  }

  detach() {
    const s = this.socket;
    s.removeListener('data', this._onData);
    s.removeListener('end', this._onEnd);
    s.removeListener('close', this._onEnd);
    s.removeListener('error', this._onError);
    const rest = this.buf;
    this.buf = Buffer.alloc(0);
    return rest;
  }
}

function buildServerCommand({ scidHex, maxSize, maxFps, bitRate }) {
  const args = [
    `CLASSPATH=${DEVICE_SERVER_PATH}`,
    'app_process',
    '/',
    'com.genymobile.scrcpy.Server',
    SCRCPY_VERSION,
    `scid=${scidHex}`,
    'log_level=info',
    'video=true',
    'audio=false',
    'control=true',
    'tunnel_forward=true',
    'video_codec=h264',
  ];
  if (maxSize > 0) args.push(`max_size=${maxSize}`);
  if (maxFps > 0) args.push(`max_fps=${maxFps}`);
  if (bitRate > 0) args.push(`video_bit_rate=${bitRate}`);
  args.push('stay_awake=true', 'power_on=true', 'cleanup=true', 'clipboard_autosync=true');
  return args.join(' ');
}

class CastSession extends EventEmitter {
  constructor({ adbPath, serverJarPath, serial, settings }) {
    super();
    this.adbPath = adbPath;
    this.serverJarPath = serverJarPath;
    this.serial = serial;
    this.settings = settings || {};
    this.stopped = false;
    this.streaming = false;
    this.procExited = false;
    this.cleaned = false;
    this.forwarded = false;
    this.closedEmitted = false;
    this.videoSocket = null;
    this.controlSocket = null;
    this.proc = null;
    this.parser = null;
    this.deviceName = '';
    this.width = 0;
    this.height = 0;
    this.procOutput = '';
  }

  _emitEvent(evt) {
    this.emit('event', evt);
  }

  _state(state, message = '') {
    this._emitEvent({ type: 'state', state, message });
  }

  _serverExitMessage() {
    const lines = this.procOutput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const tail = lines.slice(-3).join(' | ').slice(0, 240);
    if (tail) return `设备端投屏服务启动失败：${tail}`;
    return '设备端投屏服务启动失败，请确认手机已开启 USB 调试并允许模拟点击（部分机型需开启“USB 调试（安全设置）”）';
  }

  async start() {
    this.settings = {
      maxSize: clampInt(this.settings.maxSize, 0, 3840, 0),
      maxFps: clampInt(this.settings.maxFps, 0, 120, 60),
      bitRate: clampInt(this.settings.bitRate, 1_000_000, 50_000_000, 8_000_000),
    };

    if (!fs.existsSync(this.adbPath)) {
      throw new Error('未找到 ADB 组件（adb.exe），请重新安装 CastDock');
    }
    if (!fs.existsSync(this.serverJarPath)) {
      throw new Error('未找到 scrcpy-server.jar，请重新安装 CastDock');
    }

    this.scid = crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff;
    this.scidHex = this.scid.toString(16).padStart(8, '0');
    this.port = await getFreePort();

    this._state('pushing', '正在向手机推送投屏服务…');
    const push = await runAdb(
      this.adbPath,
      ['-s', this.serial, 'push', this.serverJarPath, DEVICE_SERVER_PATH],
      30000,
    );
    if (push.code !== 0) throw new Error(friendlyAdbError(push));
    if (this.stopped) throw new Error('已取消连接');

    this._state('forwarding', '正在建立 USB 投屏通道…');
    const fwd = await runAdb(
      this.adbPath,
      ['-s', this.serial, 'forward', `tcp:${this.port}`, `localabstract:scrcpy_${this.scidHex}`],
      10000,
    );
    if (fwd.code !== 0) throw new Error(friendlyAdbError(fwd));
    this.forwarded = true;
    if (this.stopped) throw new Error('已取消连接');

    this._state('starting', '正在启动设备端投屏服务…');
    const cmd = buildServerCommand({
      scidHex: this.scidHex,
      maxSize: this.settings.maxSize,
      maxFps: this.settings.maxFps,
      bitRate: this.settings.bitRate,
    });
    const proc = spawn(this.adbPath, ['-s', this.serial, 'shell', cmd], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.proc = proc;
    const append = (d) => {
      this.procOutput = (this.procOutput + d.toString('utf8')).slice(-8192);
    };
    proc.stdout.on('data', append);
    proc.stderr.on('data', append);
    proc.on('error', (err) => {
      this.procSpawnError = err;
    });
    proc.on('exit', (code) => this._onProcExit(code));

    // Connect the video socket. With tunnel_forward, the server accepts sockets
    // in order (video, audio, control) and sends one dummy byte on the first.
    let connected = null;
    const deadline = Date.now() + 15000;
    while (!this.stopped) {
      if (this.procExited) throw new Error(this._serverExitMessage());
      if (this.procSpawnError) throw new Error(`无法启动 ADB：${this.procSpawnError.message}`);
      let sock = null;
      try {
        sock = await connectTcp(this.port, 600);
        const reader = new SocketReader(sock);
        await reader.readExactly(1, 400); // dummy byte
        connected = { sock, reader };
        break;
      } catch {
        if (sock) sock.destroy();
        if (Date.now() > deadline) break;
        await sleep(120);
      }
    }
    if (!connected) {
      await sleep(150);
      throw new Error(
        this.procOutput.trim()
          ? this._serverExitMessage()
          : '连接设备超时，请重新插拔 USB 线并确认手机已允许 USB 调试',
      );
    }
    if (this.stopped) {
      connected.sock.destroy();
      throw new Error('已取消连接');
    }

    this.videoSocket = connected.sock;
    const reader = connected.reader;

    // IMPORTANT: open the control socket BEFORE reading device name/codec.
    // scrcpy-server's DesktopConnection.open() accepts sockets in order
    // (video -> control) and only sends device/stream metadata after the
    // control socket has been accepted. Reading 64+4 bytes first deadlocks
    // until the 3s read timeout on real devices.
    try {
      const ctrl = await connectTcp(this.port, 2000);
      ctrl.setNoDelay(true);
      this.controlSocket = ctrl;
      ctrl.on('data', () => {}); // ignore device -> client messages (clipboard etc.)
      ctrl.on('error', () => {});
    } catch {
      this.stop();
      throw new Error('无法建立控制通道，请重试');
    }

    this._state('handshaking', '正在读取画面参数…');
    try {
      const nameBuf = await reader.readExactly(64, 3000);
      const zero = nameBuf.indexOf(0);
      this.deviceName = nameBuf.subarray(0, zero === -1 ? 64 : zero).toString('utf8').trim();
      const codecBuf = await reader.readExactly(4, 3000);
      if (codecBuf[0] === 0 && codecBuf[1] === 0 && codecBuf[2] === 0) {
        throw new Error('设备拒绝了投屏请求，请确认系统版本受支持（Android 5.0+ / HarmonyOS 4.x）');
      }
      const codec = codecBuf.toString('latin1');
      if (codec !== 'h264') throw new Error(`不支持的视频编码：${codec}`);
    } catch (err) {
      this.stop();
      throw new Error(err.message || '读取画面参数失败');
    }

    this._emitEvent({ type: 'meta', deviceName: this.deviceName, codec: 'h264' });
    this.parser = new VideoStreamParser((evt) => {
      if (evt.type === 'meta') {
        if (!this.deviceName && evt.deviceName) this.deviceName = evt.deviceName;
        this._emitEvent({
          type: 'meta',
          deviceName: this.deviceName || evt.deviceName || '',
          codec: evt.codec,
        });
      } else if (evt.type === 'session') {
        this.width = evt.width;
        this.height = evt.height;
        this._emitEvent({ type: 'session', width: evt.width, height: evt.height });
      } else if (evt.type === 'frame') {
        this._emitEvent({
          type: 'frame',
          config: evt.config,
          keyFrame: evt.keyFrame,
          pts: evt.pts,
          data: evt.data,
        });
      } else if (evt.type === 'error') {
        this._emitEvent({ type: 'error', message: evt.message });
      }
    }, { skipMeta: true });

    const leftover = reader.detach();
    if (leftover.length) this.parser.feed(leftover);
    this.videoSocket.on('data', (d) => {
      if (this.parser) this.parser.feed(d);
    });
    this.videoSocket.on('close', () => this._onVideoClosed());
    this.videoSocket.on('error', () => {});

    this.streaming = true;
    this._state('streaming', '投屏已连接');
  }

  sendControl(buf) {
    const s = this.controlSocket;
    if (!s || s.destroyed || !s.writable) return false;
    try {
      s.write(buf);
      return true;
    } catch {
      return false;
    }
  }

  _onProcExit(code) {
    this.procExited = true;
    if (this.stopped) return;
    if (this.streaming) {
      this._failAndClose(
        code === 0
          ? '设备端投屏服务已结束，请重新连接'
          : '设备端投屏服务已退出，请重新连接',
      );
    }
  }

  _onVideoClosed() {
    if (this.stopped) return;
    this._failAndClose('设备连接已断开，请重新插拔 USB 线');
  }

  _cleanup() {
    if (this.cleaned) return;
    this.cleaned = true;
    try {
      if (this.videoSocket) this.videoSocket.destroy();
    } catch {}
    try {
      if (this.controlSocket) this.controlSocket.destroy();
    } catch {}
    try {
      if (this.proc) this.proc.kill();
    } catch {}
    if (this.forwarded && this.adbPath && this.port) {
      this.forwarded = false;
      try {
        runAdb(
          this.adbPath,
          ['-s', this.serial, 'forward', '--remove', `tcp:${this.port}`],
          5000,
        ).catch(() => {});
      } catch {}
    }
  }

  _emitClosed(payload) {
    if (this.closedEmitted) return;
    this.closedEmitted = true;
    this._emitEvent({ type: 'closed', ...payload });
  }

  _failAndClose(message) {
    if (this.stopped) return;
    this.stopped = true;
    this.streaming = false;
    this._cleanup();
    this._emitClosed({ reason: 'error', message });
  }

  stop(reason = 'stopped') {
    if (this.stopped) return;
    this.stopped = true;
    this.streaming = false;
    this._cleanup();
    this._emitClosed({ reason, message: '' });
  }
}

module.exports = { CastSession, buildServerCommand, SocketReader };