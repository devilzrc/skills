import * as fs from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';

export const userRoot = fs.realpathSync(homedir());
export const userManifest = '.agents/session-progress/install.json';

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
