import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function readIfPresent(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function createWorkspaceStorage(file, initial) {
  let previous;
  return {
    load() {
      previous = readIfPresent(file);
      return previous === null ? initial : JSON.parse(previous);
    },
    save(snapshot) {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      const lockFile = `${file}.lock`;
      let lock;
      try {
        lock = openSync(lockFile, 'wx', 0o600);
      } catch (error) {
        if (error.code === 'EEXIST') throw Error('工作区正在由另一个终端保存，请稍后重新预览。');
        throw error;
      }
      const temporary = `${file}.${crypto.randomUUID()}.tmp`;
      try {
        if (readIfPresent(file) !== previous) throw Error('工作区已在其他终端更新，请重开当前终端。');
        const next = JSON.stringify(snapshot, null, 2) + '\n';
        const handle = openSync(temporary, 'wx', 0o600);
        try {
          writeFileSync(handle, next, 'utf8');
          fsyncSync(handle);
        } finally {
          closeSync(handle);
        }
        renameSync(temporary, file);
        previous = next;
      } finally {
        // Cleanup errors after a rename must not turn a committed write into a failure.
        try { closeSync(lock); } catch {}
        try { rmSync(lockFile, { force: true }); } catch {}
        try { rmSync(temporary, { force: true }); } catch {}
      }
    },
  };
}
