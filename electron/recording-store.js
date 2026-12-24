'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE_PREFIX = 'castdock-rec-';
const FILE_SUFFIX = '.part';

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

/**
 * Stores an in-progress recording as an append-only temp file so large
 * recordings never have to cross the Electron IPC boundary in one piece.
 */
class RecordingStore {
  constructor(dir) {
    this.dir = dir;
    this.entries = new Map();
  }

  _filePath(id) {
    return path.join(this.dir, `${FILE_PREFIX}${id}${FILE_SUFFIX}`);
  }

  async begin() {
    await fs.promises.mkdir(this.dir, { recursive: true });
    const id = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const filePath = this._filePath(id);
    await fs.promises.writeFile(filePath, Buffer.alloc(0));
    this.entries.set(id, { path: filePath, bytes: 0 });
    return { id, path: filePath };
  }

  has(id) {
    return this.entries.has(id);
  }

  async append(id, data) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('录制会话不存在或已结束');
    const buf = toBuffer(data);
    if (!buf) throw new Error('无效的录制数据');
    if (buf.length === 0) return entry.bytes;
    await fs.promises.appendFile(entry.path, buf);
    entry.bytes += buf.length;
    return entry.bytes;
  }

  async discard(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    await fs.promises.rm(entry.path, { force: true });
  }

  async commit(id, destPath) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('录制会话不存在或已结束');
    this.entries.delete(id);
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    try {
      await fs.promises.rename(entry.path, destPath);
    } catch (err) {
      if (err && err.code === 'EXDEV') {
        await fs.promises.copyFile(entry.path, destPath);
        await fs.promises.rm(entry.path, { force: true });
      } else {
        this.entries.set(id, entry);
        throw err;
      }
    }
    return entry.bytes;
  }

  async cleanupAll() {
    const ids = Array.from(this.entries.keys());
    await Promise.all(ids.map((id) => this.discard(id).catch(() => {})));
  }

  /** Remove orphaned temp files left by a previous crash or forced exit. */
  async cleanupStale(maxAgeMs = 24 * 60 * 60 * 1000) {
    let names;
    try {
      names = await fs.promises.readdir(this.dir);
    } catch {
      return 0;
    }
    const now = Date.now();
    let removed = 0;
    for (const name of names) {
      if (!name.startsWith(FILE_PREFIX) || !name.endsWith(FILE_SUFFIX)) continue;
      const filePath = path.join(this.dir, name);
      try {
        const st = await fs.promises.stat(filePath);
        if (now - st.mtimeMs > maxAgeMs) {
          await fs.promises.rm(filePath, { force: true });
          removed += 1;
        }
      } catch {
        // ignore files that disappeared concurrently
      }
    }
    return removed;
  }
}

module.exports = { RecordingStore, toBuffer };