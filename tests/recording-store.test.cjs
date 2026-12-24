'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RecordingStore } = require('../electron/recording-store');

async function makeStore() {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'castdock-rec-test-'));
  return { dir, store: new RecordingStore(dir) };
}

test('RecordingStore appends chunks in order and commits the final file', async () => {
  const { dir, store } = await makeStore();
  try {
    const { id, path: tempPath } = await store.begin();
    await store.append(id, Buffer.from('hello '));
    await store.append(id, new Uint8Array(Buffer.from('world')).buffer);
    await store.append(id, new Uint8Array(Buffer.from('!')));

    const dest = path.join(dir, 'out', 'video.mp4');
    const bytes = await store.commit(id, dest);

    assert.equal(bytes, 12);
    assert.equal(await fs.promises.readFile(dest, 'utf8'), 'hello world!');
    assert.equal(fs.existsSync(tempPath), false);
    assert.equal(store.has(id), false);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

test('RecordingStore discards temp files and rejects unknown sessions', async () => {
  const { dir, store } = await makeStore();
  try {
    const { id, path: tempPath } = await store.begin();
    await store.append(id, Buffer.from('data'));
    await store.discard(id);
    assert.equal(fs.existsSync(tempPath), false);
    await assert.rejects(() => store.append(id, Buffer.from('x')), /录制会话/);
    await assert.rejects(() => store.commit(id, path.join(dir, 'x.mp4')), /录制会话/);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

test('RecordingStore cleanupStale removes only old castdock part files', async () => {
  const { dir, store } = await makeStore();
  try {
    const oldFile = path.join(dir, 'castdock-rec-old.part');
    const newFile = path.join(dir, 'castdock-rec-new.part');
    const otherFile = path.join(dir, 'unrelated.part');
    await fs.promises.writeFile(oldFile, 'a');
    await fs.promises.writeFile(newFile, 'b');
    await fs.promises.writeFile(otherFile, 'c');
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await fs.promises.utimes(oldFile, old, old);

    const removed = await store.cleanupStale(24 * 60 * 60 * 1000);
    assert.equal(removed, 1);
    assert.equal(fs.existsSync(oldFile), false);
    assert.equal(fs.existsSync(newFile), true);
    assert.equal(fs.existsSync(otherFile), true);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});