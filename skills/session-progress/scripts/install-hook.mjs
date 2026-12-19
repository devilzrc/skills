import * as fs from 'node:fs';
import path from 'node:path';
import { launcherCommand, shellPath, useLauncher } from './launcher.mjs';
import { createHash } from 'node:crypto';
import { tomlLayer, planToml } from './install-toml.mjs';

const signature = group => createHash('sha256').update(JSON.stringify(group)).digest('hex');
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const events = {
  SessionStart: { matcher: '^(startup|resume|clear|fork|compact)$', action: 'compact-hook', status: 'Check session and restore progress' },
  SessionEnd: { action: 'lifecycle-hook', status: 'Reconcile saved chat status' },
  PreCompact: { matcher: '^(manual|auto)$', action: 'save-hook', status: 'Check save before compaction' },
  Stop: { action: 'save-hook', status: 'Check save before finishing' },
};

function definition(script, event) {
  const { matcher, action, status } = events[event];
  let command;
  if (script) {
    const entry = useLauncher ? launcherCommand(path.dirname(script)) + ' progress' : 'node ' + shellPath(script);
    command = entry + ' ' + action;
  } else if (useLauncher) {
    const scripts = '$HOME/.agents/skills/session-progress/scripts/';
    command = process.platform === 'win32'
      ? 'if (Test-Path -LiteralPath "' + scripts + 'run.ps1") { powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + scripts + 'run.ps1" progress ' + action + ' }'
      : 'if [ -f "' + scripts + 'run.sh" ]; then sh "' + scripts + 'run.sh" progress ' + action + '; fi';
  } else {
    // A project may outlive the user install or be opened under a different account.
    const loader = "const p=require('node:path').join(require('node:os').homedir(),'.agents/skills/session-progress/scripts/progress.mjs');" +
      "if(require('node:fs').existsSync(p)){process.argv.splice(1,0,p);import(require('node:url').pathToFileURL(p).href)}";
    command = 'node -e "' + loader + '" ' + action;
  }
  return { matcher, hooks: [{ type: 'command', command, statusMessage: 'Session Progress · ' + status }] };
}

function isManualHook(group, event) {
  if (event === 'SessionStart' && !['^compact$', 'compact', events.SessionStart.matcher, undefined].includes(group?.matcher)) {
    return false;
  }
  return Array.isArray(group?.hooks) && group.hooks.some(h => h?.type === 'command' &&
    /session-progress[\\/]scripts[\\/](?:progress\.mjs["']?|run\.(?:ps1|sh)["']?\s+progress)\s+(compact-hook|save-hook|lifecycle-hook)\s*$/.test(h.command) &&
    h.command.trimEnd().endsWith(events[event].action));
}

function planHooks(file, script, owner, remove) {
  const exists = fs.existsSync(file);
  const original = exists ? fs.readFileSync(file) : Buffer.alloc(0);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original);
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  let config;
  try {
    config = exists ? JSON.parse(text.slice(bom.length)) : {};
    if (!isObject(config) || (config.hooks !== undefined && !isObject(config.hooks)) ||
        Object.keys(events).some(name => config.hooks?.[name] !== undefined && !Array.isArray(config.hooks[name]))) {
      throw new Error('invalid structure');
    }
  } catch {
    throw new Error('无法安全合并 ' + file + '，请核对 JSON 格式，或用 --no-compact-hook 跳过注册。');
  }

  // In 0.11.0 only SessionStart was registered and its signature lived on the directory.
  const previous = owner?.events ?? (owner?.signature ? { SessionStart: owner } : {});
  const next = { hadFile: owner?.hadFile ?? exists, hadHooks: owner?.hadHooks ?? Boolean(config.hooks), events: {} };
  let changed = false;
  for (const event of Object.keys(events)) {
    const saved = previous[event];
    if (remove && !saved) {
      continue;
    }
    const groups = config.hooks?.[event] ?? [];
    const group = definition(script, event);
    const index = saved ? groups.findIndex(item => signature(item) === saved.signature) : -1;
    if (saved && index === -1 && (!remove || groups.some(g => isManualHook(g, event) ||
        g?.hooks?.some?.(h => h?.statusMessage === group.hooks[0].statusMessage)))) {
      throw new Error(event + ' 已被手动修改，未覆盖 ' + file);
    }
    if (remove) {
      if (index !== -1) {
        groups.splice(index, 1);
        if (!groups.length && !saved.hadEvent) {
          delete config.hooks[event];
        }
        changed = true;
      }
      continue;
    }
    if (index === -1 && groups.some(g => isManualHook(g, event))) {
      continue;
    }
    const digest = signature(group);
    next.events[event] = { hadEvent: saved?.hadEvent ?? Boolean(config.hooks?.[event]), signature: digest };
    if (saved?.signature === digest) {
      continue;
    }
    if (index === -1) {
      groups.push(group);
    } else {
      groups[index] = group;
    }
    config.hooks ??= {};
    config.hooks[event] = groups;
    changed = true;
  }
  const result = !remove && Object.keys(next.events).length ? { owner: next } : {};
  if (!changed) {
    return result;
  }
  if (remove && !Object.keys(config.hooks).length && !owner.hadHooks) {
    delete config.hooks;
  }
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const indent = text.match(/\n([ \t]+)"/)?.[1] ?? (exists && !text.trim().includes('\n') ? 0 : 2);
  const end = !exists || text.endsWith('\n') ? nl : '';
  const removeFile = remove && !Object.keys(config).length && !owner.hadFile;
  const updated = removeFile ? '' : bom + JSON.stringify(config, null, indent).replaceAll('\n', nl) + end;
  return { ...result, edit: { file, original, updated, exists, removeFile } };
}

function hasOtherJsonHooks(file, cleanup) {
  if (cleanup?.removeFile || !fs.existsSync(file)) {
    return false;
  }
  const text = cleanup?.updated ?? fs.readFileSync(file, 'utf8');
  try {
    const config = JSON.parse(text.replace(/^\uFEFF/, ''));
    return Object.values(config.hooks ?? {}).some(groups => Array.isArray(groups) && groups.length > 0);
  } catch {
    throw new Error('无法读取现有 Codex Hook，未修改 ' + file);
  }
}

// Only move groups verified against the previous install. Trust is owned by Codex.
export function planCodexHooks(json, toml, script, owner, remove) {
  const managedToml = owner?.format === 'toml';
  const layer = remove && !managedToml ? null : tomlLayer(toml, managedToml ? owner : null);
  if (!managedToml && !layer?.inline) {
    const plan = planHooks(json, script, owner, remove);
    return { owner:plan.owner, edits:plan.edit ? [plan.edit] : [] };
  }
  if (remove) {
    const { edit } = planToml(layer);
    return { edits:[edit] };
  }

  // Examine what would remain after removing just the old JSON registration.
  const cleanup = !managedToml && owner ? planHooks(json, script, owner, true).edit : null;
  const hasJson = hasOtherJsonHooks(json, cleanup);
  if (hasJson && layer.inline) {
    throw new Error('config.toml 和 hooks.json 中均有用户自定义 Hook，无法自动合并。请先将自定义 Hook 统一到一个文件。' + toml);
  }
  if (hasJson) {
    const plan = planHooks(json, script, null, false);
    return { owner:plan.owner, edits:[planToml(layer).edit, plan.edit].filter(Boolean) };
  }
  const definitions = Object.keys(events).map(event => [event, definition(script, event)]);
  const plan = planToml(layer, definitions);
  return { owner:plan.owner, edits:[cleanup, plan.edit].filter(Boolean) };
}

// Only pass a validated client tag and UUID. Never interpolate paths or prompt text.
export function planAntigravity(file, owner, remove, dest) {
  if (remove && !owner) {
    return {};
  }
  const exists = fs.existsSync(file);
  const original = exists ? fs.readFileSync(file) : Buffer.alloc(0);
  const text = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(original);
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const config = exists ? JSON.parse(text.slice(bom.length)) : {};
  if (!isObject(config)) {
    throw new Error('无法合并 Antigravity Hook ' + file);
  }
  const key = 'session-progress';
  const saved = config[key];
  if ((owner && (!saved || signature(saved) !== owner.signature)) || (!owner && Object.hasOwn(config,key))) {
    throw new Error('Antigravity Hook 同名冲突或已修改，请核对 ' + file);
  }
  let next;
  if (remove) {
    delete config[key];
  } else {
    const prompt = 'Session Progress: new Antigravity main chat. Read the session-progress skill. ' +
      'Respect resume and explicit commands, read-only and no-record first. Never enroll an older chat. ';
    const code = "const e=JSON.parse(require('node:fs').readFileSync(0,'utf8'));" +
      "const id=e.conversationId;" +
      "if(e.hookEventName==='SessionStart'&&e.cwd&&typeof id==='string'&&id&&id===e.rootConversationId){" +
      "const p=String(e.transcriptPath||'').replaceAll(String.fromCharCode(92),'/');" +
      "const kind=['antigravity','antigravity-cli','antigravity-ide'].findIndex(n=>" +
      "p.endsWith('/'+n+'/brain/'+id+'/.system_generated/logs/transcript.jsonl'));" +
      "const tag=kind>=0&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)?" +
      "'For this chat put --ag '+['app','cli','ide'][kind]+':'+id+' before the progress.mjs subcommand. '+" +
      "'Use start --auto only for a first substantive request.':'Use the fallback without a client ID.';" +
      "console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:'" + prompt + "'+tag}}]}))}";
    const engine = useLauncher ? launcherCommand(path.join(dest, 'scripts'), true) : 'node';
    const command = engine + ' -e "' + code + '"';
    config[key] = { SessionStart:[{type:'command',command}] };
    next = {hadFile:owner?.hadFile ?? exists,signature:signature(config[key])};
    if (next.signature === owner?.signature) {
      return {owner:next};
    }
  }
  const removeFile = Boolean(remove && !owner.hadFile && !Object.keys(config).length);
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const updated = bom + JSON.stringify(config,null,2).replaceAll('\n',nl) + nl;
  return {owner:next,edit:{file,exists,original,updated,removeFile,backupName:'antigravity-hooks.json'}};
}
