'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const {
  parseAdbDevices,
  buildGetpropCommand,
  parseGetpropOutput,
  describeOs,
} = require('./scrcpy-protocol');

function runAdb(adbPath, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(
      adbPath,
      args,
      { encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
        resolve({
          code,
          stdout: stdout || '',
          stderr: stderr || '',
          error: err || null,
        });
      },
    );
  });
}

function friendlyAdbError(result) {
  const text = `${result?.stderr || ''}\n${result?.stdout || ''}\n${result?.error?.message || ''}`;
  const lower = text.toLowerCase();
  if (result?.error?.code === 'ENOENT') {
    return '未找到 ADB 组件（adb.exe），请重新安装 CastDock';
  }
  if (lower.includes('unauthorized')) {
    return '设备未授权 USB 调试，请在手机上点击“允许 USB 调试”后重试';
  }
  if (lower.includes('no devices/emulators found') || lower.includes('not found')) {
    return '未找到设备，请检查 USB-C 数据线是否支持数据传输并重新插拔';
  }
  if (lower.includes('device offline')) {
    return '设备离线，请重新插拔 USB 线或在手机上重新确认 USB 调试';
  }
  if (lower.includes('closed') || lower.includes('protocol fault')) {
    return '与设备的 ADB 连接中断，请重新插拔 USB 线后重试';
  }
  if (lower.includes('cannot connect') || lower.includes('failed to connect')) {
    return '无法连接到设备上的投屏服务，请重新插拔 USB 线后重试';
  }
  const detail = (result?.stderr || result?.stdout || result?.error?.message || '').trim().split(/\r?\n/).slice(-2).join(' ');
  return detail ? `ADB 操作失败：${detail}` : 'ADB 操作失败';
}

/** List connected ADB devices with model / OS information. */
async function listDevices(adbPath) {
  if (!adbPath || !fs.existsSync(adbPath)) {
    return { ok: false, error: '未找到 ADB 组件（adb.exe），请重新安装 CastDock', devices: [] };
  }

  let res = await runAdb(adbPath, ['devices', '-l'], 15000);
  if (res.code !== 0 && !res.stdout.includes('List of devices')) {
    // Try to start the ADB server once, then retry.
    await runAdb(adbPath, ['start-server'], 15000);
    res = await runAdb(adbPath, ['devices', '-l'], 15000);
  }
  if (res.code !== 0 && !res.stdout.includes('List of devices')) {
    return { ok: false, error: friendlyAdbError(res), devices: [] };
  }

  const rawDevices = parseAdbDevices(res.stdout);
  const devices = await Promise.all(
    rawDevices.map(async (d) => {
      if (d.state !== 'device') {
        return {
          serial: d.serial,
          state: d.state,
          model: d.model || d.serial,
          product: d.product,
          device: d.device,
          osFamily: 'Android',
          osLabel: '',
          androidVersion: '',
          sdk: '',
          manufacturer: '',
          unauthorized: d.state === 'unauthorized',
        };
      }
      const propRes = await runAdb(adbPath, ['-s', d.serial, 'shell', buildGetpropCommand()], 8000);
      const props = propRes.code === 0 ? parseGetpropOutput(propRes.stdout) : {};
      const info = describeOs(props, d.model || d.serial);
      return {
        serial: d.serial,
        state: 'device',
        model: info.model || d.model || d.serial,
        product: d.product,
        device: d.device,
        osFamily: info.osFamily,
        osLabel: info.osLabel,
        androidVersion: info.androidVersion,
        sdk: info.sdk,
        manufacturer: info.manufacturer,
        unauthorized: false,
      };
    }),
  );

  // Put ready devices first, keep stable order otherwise.
  devices.sort((a, b) => (a.state === 'device' ? 0 : 1) - (b.state === 'device' ? 0 : 1));
  return { ok: true, devices };
}

module.exports = { runAdb, friendlyAdbError, listDevices };