import * as fs from 'node:fs';
import path from 'node:path';
import { homedir, hostname } from 'node:os';

export const userRoot = fs.realpathSync(homedir());
export const userManifest = '.agents/session-progress/install.json';

// Windows file URIs and process.cwd() may spell the same drive differently.
// Keep directory names, UNC paths and all non-Windows paths exact.
export function workspaceKey(dir) {
  if (process.platform === 'win32' && typeof dir === 'string' && /^[a-z]:\\/.test(dir)) {
    return dir[0].toUpperCase() + dir.slice(1);
  }
  return dir;
}

// Existing hashes include the original drive spelling. Never create a second binding or batch.
export function workspaceIndex(workspace, pathFor) {
  const file = pathFor(workspace);
  if (process.platform !== 'win32' || !/^[A-Z]:\\/.test(workspace)) {
    return { file, workspace };
  }
  const legacy = workspace[0].toLowerCase() + workspace.slice(1);
  const alternate = pathFor(legacy);
  if (!fs.existsSync(alternate)) {
    return { file, workspace };
  }
  if (fs.existsSync(file)) {
    throw new Error('同一工作副本的盘符大小写索引冲突，请先核对。');
  }
  return { file:alternate, workspace:legacy };
}

// Older local locks contain just the PID. Never take a lock on a timeout or access error.
function recoverLock(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 512) {
      return false;
    }
    const owner = fs.readFileSync(file, 'utf8');
    const match = /^([1-9]\d{0,9})(?:@(.+))?$/.exec(owner);
    if (!match || Number(match[1]) > 0x7fffffff || (match[2] && match[2] !== hostname())) {
      return false;
    }
    const pid = Number(match[1]);
    try {
      process.kill(pid, 0);
      return false;
    } catch (error) {
      if (error.code !== 'ESRCH') {
        return false;
      }
    }
    // Serialize contenders for this dead owner and recheck before unlinking.
    const guard = file + '.recover-' + pid;
    fs.mkdirSync(guard);
    try {
      if (fs.lstatSync(file).isFile() && fs.readFileSync(file, 'utf8') === owner) {
        fs.unlinkSync(file);
        return true;
      }
    } finally {
      fs.rmdirSync(guard);
    }
  } catch {
    // Another writer won the race, or the owner cannot be verified.
  }
  return false;
}

export async function withFileLock(file, action, retries = 80) {
  const owner = process.pid + '@' + hostname();
  for (let n = 0; ; n++) {
    try {
      fs.writeFileSync(file, owner, { flag: 'wx', mode: 0o600 });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST' || n >= retries) {
        throw new Error('进度目录无法加锁，请检查权限或占用进程。' + file + ' ' + error.code);
      }
      if (n % 10 !== 0 || !recoverLock(file)) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
  }
  try {
    return await action();
  } finally {
    if (fs.readFileSync(file, 'utf8') === owner) {
      fs.unlinkSync(file);
    }
  }
}

export function sharedParent(project, settings) {
  const shared = settings?.shared;
  if (shared && path.relative(shared.hub, path.dirname(project)) === '' &&
      shared.children.includes(path.basename(project))) {
    return shared.hub;
  }
}

// Do not infer a project boundary from a random ancestor's AGENTS.md or progress folder.
export function projectRoot(cwd, settings, boundary) {
  for (let dir = cwd; dir !== path.dirname(dir) && dir !== userRoot && dir !== boundary; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.agents/session-progress.json')) ||
        fs.existsSync(path.join(dir, '.git')) || sharedParent(dir, settings)) {
      return dir;
    }
  }
  return boundary ?? cwd;
}

export function readSettings(file) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (config?.skill !== 'session-progress') {
    throw new Error('无法识别进度配置，请先核对 ' + file);
  }
  return config;
}
