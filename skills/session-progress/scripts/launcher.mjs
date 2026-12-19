import path from 'node:path';

// Clients can inject private binaries into PATH for a single shell. Hooks also run outside that shell.
export const useLauncher = process.env.SESSION_PROGRESS_RUNNER === 'launcher' ||
  Boolean(process.versions.electron) || /[\\/](?:codex-runtimes|OpenAI\.CodexPrimaryRuntime[^\\/]*|cua_node)[\\/]/i.test(process.execPath);

const windows = process.platform === 'win32';

export function shellPath(file) {
  const literal = windows
    ? file.replaceAll('\\', '/').replace(/['\u2018-\u201b]/g, char => char + char)
    : file.replaceAll("'", "'\\''");
  return "'" + literal + "'";
}

export function launcherCommand(scripts, antigravity = false) {
  if (!windows) {
    return 'sh ' + shellPath(path.join(scripts, 'run.sh'));
  }
  const file = path.join(scripts, 'run.ps1');
  // Antigravity uses the Windows command shell. Codex uses PowerShell.
  if (antigravity && /[%$!`\r\n"]/.test(file)) {
    throw new Error('Antigravity Hook 的启动路径含 Shell 特殊字符，请更换安装位置或用 --no-compact-hook 跳过注册。');
  }
  return 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File ' +
    (antigravity ? '"' + file + '"' : shellPath(file));
}
