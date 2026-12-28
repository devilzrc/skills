#!/usr/bin/env node
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { userRoot, userManifest, sharedParent, readSettings } from './workspace.mjs';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { planCodexHooks, planAntigravity } from './install-hook.mjs';
import { fingerprint, installedFingerprint, verifyInstalledVersion, version } from './version.mjs';
import { shortcutFiles } from './shortcuts.mjs';
import support from './node-runtime.cjs';
import { useLauncher } from './launcher.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = path.resolve(source, '../..');
const usage = [
  'Session Progress ' + version + ' · Codex / Antigravity (partial)',
  'session-progress --global [--dry-run] [--update | --uninstall]',
  'session-progress --project <directory> [--dry-run] [--update | --uninstall]',
  '  --global, -g        Install skills, rules and hooks for the current user',
  '  --project, -p       Install the same workflow only in the named checkout',
  '  --disable <dir>     Remove legacy project rules linked to a user installation',
  '  --dry-run           Preview changes without writing',
  '  --version           Show the version of this installer',
  '  --update            Update in place from this distribution, retaining scope and progress',
  '  --uninstall         Remove the managed entry and retain all progress',
  '  --no-compact-hook   Skip hooks, retaining the rules and shortcuts',
  '  --hub <ancestor>    Share numbers under this parent (global mode also requires --child)',
  '  --child <name>      Isolate a direct child workspace (repeatable)',
].join('\n');
const begin = '<!-- session-progress:begin -->';
const end = '<!-- session-progress:end -->';
const previousRule = [
  begin,
  '每个主会话处理第一条实质任务前，先读本文件同目录下的 .agents/skills/session-progress/SKILL.md 并按其建档或续接。' +
    '“继续1”等编号直接恢复。有实质进展时在回复前更新快照。明确只读或不留档时只能查看。子代理和简单闲聊跳过。',
  end
].join('\n') + '\n';
const previousTurnRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。“整理所有会话”仅限新会话首条请求，发起会话不建档。其他任务按进度索引沿用已有绑定，新任务建档，“继续1”等编号直接恢复。' +
    '已有进度的主会话每轮最终回复前自动保存本轮快照，包括追问和澄清，无新结论时只刷新保存时间。明确只读、不留档或子代理跳过。',
  end
].join('\n') + '\n';
const compactRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。“整理所有会话”仅限新会话首条请求，发起会话不建档。其他任务按进度索引沿用已有绑定，新任务建档，“继续1”等编号直接恢复。' +
    '已有进度的主会话每轮最终回复前自动保存。重要裁定及时记入关键记录，压缩上下文后先重读当前进度，保留全部有效约束和待办。明确只读、不留档或子代理跳过。',
  end
].join('\n') + '\n';
const savedRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。仅对确认在启用后新开的会话首轮自动建档。session:null只表示没有绑定记录，未绑定的旧会话正常聊天不建档、不编号、不保存，新会话按 Skill 验证后建档。“整理所有会话”仅限新会话首条请求，发起会话不建档。“继续1”等编号按索引恢复。' +
    '已绑定的会话每轮最终回复前自动保存，重要裁定及时记录。压缩后先用 capture current session 重新读取当前快照、关键记录和版本。明确只读、不留档或子代理跳过写入。',
  end
].join('\n') + '\n';
const checkSaveRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。仅对确认在启用后新开的会话首轮自动建档。session:null只表示没有绑定记录，未绑定的旧会话正常聊天不建档、不编号、不保存，新会话按 Skill 验证后建档。“整理所有会话”仅限新会话首条请求，发起会话不建档。“继续1”等编号按索引恢复。' +
    '已绑定的会话每轮最终回复前保存，重要裁定和验证结果即时记录。压缩后先用 capture current session 重读当前快照、关键记录和版本。收到保存检查提醒时先核对本轮是否允许保存，不重复建档或回复。明确只读、不留档或子代理跳过写入。',
  end
].join('\n') + '\n';
const historyRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。仅对确认在启用后新开的会话首轮自动建档。session:null只表示没有绑定记录，未绑定的旧会话正常聊天不建档、不编号、不保存，新会话按 Skill 验证后建档。“整理所有会话”仅限新会话首条请求，发起会话不建档。“继续1”等编号按索引恢复。' +
    '已绑定会话每轮最终回复前保存，重要裁定和验证结果即时记录。压缩后先用 capture current session 重读进度。Codex 整理当前会话、压缩恢复和每轮保存前用 capture current session --history 逐页核对未处理记录，保存时带 --through。历史仅供核对。明确只读、不留档或子代理跳过写入。',
  end
].join('\n') + '\n';
const resumeRule = [
  begin,
  '主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。明确要求“继续1”、resume 1 或按主题续接时，先续接并读完最新进度，再回答或执行同条消息的后续要求。恢复前如需发进度消息，只说明正在续接。' +
    '仅对确认在启用后新开且没有要求续接的会话首轮自动建档。session:null只表示没有绑定记录，未绑定的旧会话正常聊天不建档、不编号、不保存，新会话按 Skill 验证后建档。“整理所有会话”仅限新会话首条请求，发起会话不建档。' +
    '已绑定会话每轮最终回复前保存，重要裁定和验证结果即时记录。压缩后先用 capture current session 重读进度。Codex 整理当前会话、压缩恢复和每轮保存前用 capture current session --history 逐页核对未处理记录，保存时带 --through。历史仅供核对。明确只读、不留档或子代理跳过写入。',
  end
].join('\n') + '\n';
const menuRule = resumeRule.replace(end,
  '用户从菜单选择 session-progress 或 sp- 快捷命令时，先按主 Skill 的快捷命令表处理，跳过普通自动建档。sp-resume 优先恢复进度。sp-view 和 sp-list 全程只读。sp-capture-all 仍限新会话首条请求。\n' + end);
const previousMenuRule = menuRule.replace(end, '新主会话首条实质任务按 Skill 规则自动建档。未建档的旧会话仅在用户明确选择整理或续接时处理。会话归档、恢复和删除交由客户端状态同步。\n' + end);
const firstMessageRule = previousMenuRule
  .replace(/仅对确认在启用后新开.*?发起会话不建档。/, '确认是启用后新开的主会话后，无论首条消息类型，都在处理首个用户消息前按 Skill 建立progress文档并同步会话名。session:null只表示没有绑定记录，不表示可以跳过新会话建档。')
  .replace('明确只读、不留档或子代理跳过写入。', '用户明确要求不留档或当前为子代理时跳过写入。')
  .replace('首条实质任务按 Skill 规则自动建档。', '首轮按 Skill 规则自动建档并同步会话名。');
const desktopRule = firstMessageRule.replace('用 capture current session --history 逐页核对未处理记录，保存时带 --through。',
  '按 Skill 核对历史。Codex 桌面端有 read_thread 时优先用 --codex-app 建档或续接，调用 set_thread_title 后回读标题，保存进度用 --app-turn。其他 Codex 环境用 capture current session --history 和 --through。');
const scopeMenu = text => text.replace('sp-capture-all 仍限新会话首条请求。',
  'sp-list 和 sp-capture-all 用选项选择范围，列出会话名和进度状态。sp-capture-all 可在已有主会话发起，排除当前会话，保留原绑定，确认后才补录。');
const rule = scopeMenu(desktopRule);

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

function guard(base, name) {
  let full = base;
  for (const part of name.split('/')) {
    full = path.join(full, part);
    check(!fs.lstatSync(full, { throwIfNoEntry: false })?.isSymbolicLink(), '安装路径含链接，未修改 ' + full);
  }
  return full;
}

function insideRepository(folder) {
  let current = folder;
  while (true) {
    if (fs.existsSync(path.join(current, '.git'))) {
      return true;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
}

const userRule = text => text.replace('主会话先读本文件同目录下的 .agents/skills/session-progress/SKILL.md。',
  '若当前用户安装了 ~/.agents/skills/session-progress/SKILL.md，主会话先读该文件并使用其中的全局脚本。未安装时跳过本段。');
const linkedRule = userRule(rule);
const previousAntigravityRule = userRule(firstMessageRule)
  .replaceAll('同步会话名', '在首条回复中显示完整带号标题')
  .replace('Codex 整理当前会话、压缩恢复和每轮保存前用 capture current session --history 逐页核对未处理记录，保存时带 --through。',
    '只用本次可信 Hook 提供的 --ag 标识自动建档，按 Skill 回查和保存。侧栏由用户改名。Stop 提醒只补查一次，不另建任务。');

const titleRule = previousAntigravityRule.replace('侧栏由用户改名。',
  '脚本通过 ConversationService 同步并回读当前主会话标题。未确认时保留进度并说明，按 Skill 仅重试标题同步。');
const antigravityRule = scopeMenu(titleRule);

// Accept only exact managed blocks on upgrade.
const priorBlocks = [desktopRule, firstMessageRule, previousMenuRule, menuRule, resumeRule, historyRule, checkSaveRule, savedRule];
const managedBlocks = [rule, ...priorBlocks, ...priorBlocks.map(block => block
  .replace('session:null只表示没有绑定记录，', '').replace('，新会话按 Skill 验证后建档。','。')),
  compactRule, previousTurnRule, previousRule, previousRule.replace('“继续1”', '“继续351”')];
const knownBlocks = [...new Set([antigravityRule, titleRule, previousAntigravityRule, ...managedBlocks, ...managedBlocks.map(userRule)])];

function planRule(file, remove, template) {
  const exists = fs.existsSync(file);
  const original = exists ? fs.readFileSync(file) : Buffer.alloc(0);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original);
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const block = template.replaceAll('\n', nl);
  const mark = text.includes(begin) || text.includes(end);
  if (mark) {
    const installed = knownBlocks
      .map(candidate => candidate.replaceAll('\n', nl))
      .find(candidate => text.includes(candidate));
    check(text.split(begin).length === 2 && text.split(end).length === 2 && installed,
      '入口曾被修改或标记不完整，已停止 ' + file);
    const updated = text.replace(installed, remove ? '' : block);
    return updated === text ? null : { file, exists, original, updated };
  }
  if (remove) {
    return null;
  }
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const updated = bom + block + text.slice(bom.length);
  return { file, exists, original, updated };
}

function planUserRules(root, settings, edits, remove) {
  const standard = '.codex/AGENTS.md';
  const override = '.codex/AGENTS.override.md';
  const extra = guard(root, override);
  const active = fs.existsSync(extra) && fs.readFileSync(extra,'utf8').trim() ? override : standard;
  const owners = settings.userRules ?? {};
  const next = {};
  for (const name of [standard, override, '.gemini/config/AGENTS.md']) {
    const wanted = !remove && (name === active || name.startsWith('.gemini/'));
    if (!wanted && !Object.hasOwn(owners, name)) {
      continue;
    }
    const file = guard(root, name);
    // An explicitly emptied, previously managed Codex entry should stay empty on update.
    if (wanted && name === active && Object.hasOwn(owners, name) &&
        fs.existsSync(file) && !fs.readFileSync(file, 'utf8').trim()) {
      next[name] = owners[name];
      continue;
    }
    const edit = planRule(file, !wanted, name.startsWith('.gemini/') ? antigravityRule : linkedRule);
    if (wanted) {
      next[name] = owners[name] ?? !fs.existsSync(file);
    }
    if (edit) {
      edits.push({ ...edit, backupName:name.replaceAll('/', '-'), removeFile: !wanted && owners[name] && !edit.updated });
    }
  }
  settings.userRules = next;
}

function planProjectHooks(root, dest, settings, edits, remove, skip) {
  const managed = settings.codexHooks ?? settings.compactHooks ?? [];
  const skippedBefore = settings.hooksEnabled === false || settings.compactHooks?.length === 0;
  settings.hooksEnabled = !skip && !skippedBefore;
  const targets = new Set(['.', ...(settings.children ?? [])]);
  const hookScript = settings.linked ? null : path.join(dest, 'scripts', 'progress.mjs');
  const codexHooks = [];
  const inheritedByChildren = targets.size > 1 && insideRepository(root);
  for (const dir of targets) {
    check(dir === '.' || (dir && dir !== '..' && !/[\\/:]/.test(dir)), '无效的子项目路径。');
    const owner = managed.find(item => item.dir === dir);
    if (remove && !owner) {
      continue;
    }
    if (!remove && !settings.hooksEnabled) {
      if (owner) {
        codexHooks.push(owner);
      }
      continue;
    }
    const target = dir === '.' ? root : guard(root, dir);
    if (remove && !fs.existsSync(target)) {
      continue;
    }
    check(fs.statSync(target).isDirectory(), '无效的项目目录 ' + target);
    const inherits = dir !== '.' && inheritedByChildren && !fs.existsSync(path.join(target, '.git'));
    if (inherits && !owner) {
      continue;
    }
    const json = guard(target, '.codex/hooks.json');
    const toml = guard(target, '.codex/config.toml');
    const plan = planCodexHooks(json, toml, hookScript, owner, remove || inherits);
    if (owner && plan.owner && (owner.format ?? 'json') !== (plan.owner.format ?? 'json')) {
      const direction = plan.owner.format === 'toml' ? 'hooks.json → config.toml' : 'config.toml → hooks.json';
      console.log('计划迁移 Session Progress Hook ' + direction + '，更新后请在 Codex 中核对信任状态。');
    }
    for (const edit of plan.edits) {
      edits.push({ ...edit, backupName: 'hooks-' + edits.length + path.extname(edit.file) });
    }
    if (!remove && plan.owner) {
      codexHooks.push({ ...plan.owner, dir });
    }
  }
  delete settings.compactHooks;
  settings.codexHooks = codexHooks;
}

function planShortcuts(root, settings, edits, remove) {
  const next = {};
  // Only retire a previous shortcut when the exact managed files are still present.
  const retired = settings.shortcuts?.['sp-archive'];
  if (retired) {
    const file = guard(root, '.agents/skills/sp-archive');
    if (fs.existsSync(file)) {
      check(installedFingerprint(file) === retired, '旧命令已被修改，请先核对 ' + file);
      edits.push({ file, exists:true, priorDigest:retired, backupName:'sp-archive', removeFile:true });
    }
  }
  // Older installs kept sp-capture-all in the Codex-only directory.
  const previous = settings.shortcuts?.['sp-capture-all'];
  if (previous && !settings.sharedCaptureAll) {
    const file = guard(root, '.codex/skills/sp-capture-all');
    if (fs.existsSync(file)) {
      check(installedFingerprint(file) === previous, '批量命令已被修改，未迁移 ' + file);
      edits.push({ file, exists:true, priorDigest:previous, backupName:'codex-sp-capture-all', removeFile:true });
    }
    delete settings.shortcuts['sp-capture-all'];
  }
  settings.sharedCaptureAll = true;
  for (const { name, folder, files } of shortcutFiles()) {
    const priorDigest = settings.shortcuts?.[name];
    if (remove && !priorDigest) {
      continue;
    }
    const file = guard(root, folder + '/' + name);
    const exists = fs.existsSync(file);
    if (exists) {
      check(priorDigest && installedFingerprint(file) === priorDigest,
        '快捷命令同名冲突或有本地修改，已停止 ' + file);
    }
    if (!remove) {
      next[name] = fingerprint(files);
    }
    const existingDigest = exists ? priorDigest : undefined;
    if (existingDigest !== next[name]) {
      edits.push({ file, exists, bundle: files, priorDigest, backupName: name, removeFile: remove });
    }
  }
  settings.shortcuts = next;
}

function stageSkill(directory, files, digest) {
  for (const [name, bytes] of files) {
    const file = path.join(directory, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes, { flag: 'wx' });
  }
  check(installedFingerprint(directory) === digest, '更新包校验失败。');
}

function installMode(values, positionals) {
  const linked = Boolean(values.enable || values.disable);
  const global = positionals.length === 0;
  const remove = Boolean(values.uninstall || values.disable);
  check([values.enable, values.disable, values.update, values.uninstall].filter(Boolean).length <= 1, usage);
  check(!values.global || global, usage);
  check(!values.project || (!global && !linked), usage);
  if (global) {
    check(!linked, usage);
    check(Boolean(values.hub) === Boolean(values.child?.length), '共享编号请同时指定 --hub 和 --child。');
  } else {
    check(positionals.length === 1 && positionals[0], usage);
    check(!linked || !values.child, '请对每个项目分别使用 --enable，可用 --hub 共享编号。');
  }
  return { linked, global, remove };
}

async function chooseScope(values, positionals) {
  const { createInterface } = await import('node:readline');
  const reader = createInterface({ input:process.stdin, output:process.stdout, terminal:Boolean(process.stdin.isTTY) });
  const lines = reader[Symbol.asyncIterator]();
  try {
    console.log('1. 全局安装  ·  当前用户的所有项目\n2. 项目安装  ·  仅指定目录');
    const promptEnd = process.stdout.isTTY ? '' : '\n';
    process.stdout.write('请选择 1 或 2，其他输入取消：' + promptEnd);
    const choice = (await lines.next()).value?.trim();
    if (choice === '1') {
      values.global = true;
    } else if (choice === '2') {
        process.stdout.write('请输入项目根目录：' + promptEnd);
      const folder = (await lines.next()).value?.trim().replace(/^"(.+)"$/, '$1');
      check(folder, '未选择目录，安装已取消。');
      positionals.push(folder);
      values.project = true;
    } else {
      throw new Error('已取消，未修改任何文件。');
    }
  } finally {
    reader.close();
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      global: { type: 'boolean', short: 'g' }, project: { type: 'boolean', short: 'p' },
      enable: { type: 'boolean' }, disable: { type: 'boolean' },
      hub: { type: 'string' }, child: { type: 'string', multiple: true },
      'dry-run': { type: 'boolean' }, uninstall: { type: 'boolean' }, 'no-compact-hook': { type: 'boolean' },
      update: { type: 'boolean' }, version: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
    }
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (values.version) {
    console.log(version);
    return;
  }
  const level = support();
  if (level !== 'full' && !process.env.SESSION_PROGRESS_RUNNER) {
    // A direct invocation on older Node can still find a client with SQLite.
    const scripts = path.join(source, 'scripts');
    const [shell, ...args] = process.platform === 'win32'
      ? [path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
          '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scripts, 'run.ps1')]
      : ['/bin/sh', path.join(scripts, 'run.sh')];
    const result = spawnSync(shell, [...args, 'install', ...process.argv.slice(2)], {
      stdio: 'inherit', windowsHide: true,
    });
    if (!result.error) {
      process.exitCode = result.status ?? 1;
      return;
    }
  }
  check(level !== 'unsupported', '需要 Node.js 18.3+。请用安装包的启动脚本自动查找可用版本。');
  console.log('Node.js ' + process.versions.node + ' · ' + process.execPath + (useLauncher ? ' · 通过启动脚本运行' : ''));
  if (level === 'basic') {
    console.warn('当前运行时可用于 Codex。Antigravity 会话索引需要带 node:sqlite 的 Node.js 22.13+，建议使用 Node.js 24。');
  }
  if (!values.global && !values.project && !positionals.length && !values.enable && !values.disable) {
    await chooseScope(values, positionals);
  }
  const update = Boolean(values.update);
  const { global, linked, remove } = installMode(values, positionals);
  const root = global ? userRoot : fs.realpathSync(positionals[0]);
  check(fs.statSync(root).isDirectory() && root !== path.parse(root).root && (global || path.relative(root, userRoot) !== ''),
    '请选择项目目录，不能安装到盘符根目录或用户主目录。');
  const dest = guard(linked ? userRoot : root, '.agents/skills/session-progress');
  const installed = fs.existsSync(dest);
  const inPlace = path.relative(source, dest) === '';
  check(path.basename(packageRoot) !== '.agents' || inPlace, '从已安装的目录启用时，请指定该项目根目录。');
  let globalSettings;
  if (linked && !remove) {
    const manifest = guard(userRoot, userManifest);
    check(installed && fs.existsSync(manifest), '请先使用 --global 安装当前用户的 Skill。');
    globalSettings = readSettings(manifest);
    check(globalSettings.global && globalSettings.digest === installedFingerprint(dest),
      '全局安装与记录不一致，请先核对安装内容。');
  }
  const hub = values.hub ? fs.realpathSync(values.hub) : sharedParent(root, globalSettings) ?? root;
  const up = path.relative(root, hub);
  check(global || !up || up.split(path.sep).every(x => x === '..'), '共享目录必须是项目本身或它的上级。');
  const files = new Map(['SKILL.md', 'scripts/progress.mjs', 'scripts/install.mjs', 'scripts/install-hook.mjs', 'scripts/renumber.mjs',
    'scripts/antigravity.mjs', 'scripts/codex.mjs', 'scripts/checkpoint.mjs', 'scripts/history.mjs', 'scripts/capture-all.mjs', 'scripts/version.mjs', 'scripts/install-toml.mjs', 'references/capture-all.md',
    'scripts/rename.mjs', 'scripts/shortcuts.mjs', 'scripts/workspace.mjs', 'scripts/lifecycle.mjs', 'scripts/recycle.mjs',
    'scripts/archive.mjs',
    'scripts/launcher.mjs', 'scripts/node-runtime.cjs', 'scripts/run.ps1', 'scripts/run.sh',
    'references/checkpoints.md', 'references/shortcuts.md', 'references/session-management.md', 'agents/openai.yaml'].map(
    name => [name, fs.readFileSync(path.join(source, name))]));
  const license = path.join(inPlace ? source : packageRoot, 'LICENSE');
  if (fs.existsSync(license)) {
    files.set('LICENSE', fs.readFileSync(license));
  }
  // Keep project-specific settings out of the directory hashed by the skills CLI.
  const scope = guard(root, global ? userManifest : '.agents/session-progress.json');
  const configured = fs.existsSync(scope);
  const scopeBytes = configured ? fs.readFileSync(scope) : null;
  const prior = configured ? JSON.parse(scopeBytes.toString('utf8')) : null;
  check(!configured || prior?.skill === 'session-progress', '配置文件同名冲突，已停止 ' + scope);
  check(!prior || (Boolean(prior.global) === global && Boolean(prior.linked) === linked),
    prior?.linked ? '该项目已使用全局 Skill，请用 --disable 停用项目规则。' : '已有项目级安装，请先用原安装包停用，保留原进度。');
  check(!update || (configured && installed), '未找到启用的 session-progress，请先安装或用原管理器更新。');
  if ((global || linked) && remove && !prior) {
    console.log('未安装。');
    return;
  }
  if (global) {
    check(installed === configured && (!prior || prior.installedFiles), '全局目录同名冲突或安装记录缺失，未修改 ' + dest);
    if (prior && !update) {
      verifyInstalledVersion(prior, installedFingerprint(dest));
    }
  }
  if (linked && !remove) {
    check(!fs.existsSync(guard(root, '.agents/skills/session-progress')), '请先停用项目级 Skill，避免与全局命令重复。');
  }
  const digest = fingerprint(files);
  let previous;
  let replace = false;
  if (prior?.installedFiles && (update || (inPlace && !remove))) {
    previous = verifyInstalledVersion(prior, installedFingerprint(dest));
    replace = previous !== version;
    check(replace || prior.digest === digest, '同版本文件不一致，已停止。请核对更新包。');
    check(!replace || !inPlace, '请从新版安装包执行 --update。');
  } else if (update) {
    check(inPlace, '由外部管理器安装，请先运行 npx skills update session-progress，再用项目内的 install.mjs 执行 --update。');
    previous = prior.version ?? '外部管理';
  }
  const children = (values.child || []).map(name => {
    check(name && name !== '.' && name !== '..' && !/[\\/:]/.test(name), '请仅传入直接子目录名。');
    const child = guard(global ? hub : root, name);
    check(fs.statSync(child).isDirectory(), '找不到子项目 ' + name);
    return path.basename(fs.realpathSync(child));
  });
  const settings = prior ? { ...prior } : {
    skill: 'session-progress',
    activatedAt: Math.floor(Date.now() / 1000),
    autoSince: Date.now(),
    ...(global ? { global: true } : {
      hub: up.split(path.sep).join('/') || '.',
      children,
      createdAgents: !fs.existsSync(path.join(root, 'AGENTS.md')),
    }),
    ...(linked ? { linked: true } : {}),
    installedFiles: !linked && !installed,
  };
  if (global && values.hub) {
    settings.shared = { hub, children };
  }
  if (prior && !global) {
    settings.activatedAt ??= Math.floor(fs.statSync(scope).mtimeMs / 1000);
    check((!values.hub || prior.hub === (up.split(path.sep).join('/') || '.')) &&
      (!values.child || JSON.stringify(prior.children) === JSON.stringify(children)),
      '安装范围有改动，请先停用原配置。');
  }
  if (!linked && installed && !inPlace && !update) {
    for (const [name, data] of files) {
      const full = guard(dest, name);
      check(fs.existsSync(full) && fs.readFileSync(full).equals(data), '存在同名文件或安装内容有改动，请用新版 --update 核对 ' + full);
    }
  }
  settings.version = globalSettings?.version ?? version;
  if (settings.installedFiles) {
    settings.digest = digest;
  }
  const edits = [];
  if (global) {
    // A 0.1.3 user installation exposed commands only. Do not enroll chats from that period.
    settings.autoSince ??= Date.now();
    planUserRules(root, settings, edits, remove);
  } else {
    const entries = [guard(root, 'AGENTS.md')];
    const override = guard(root, 'AGENTS.override.md');
    if (fs.existsSync(override) && fs.readFileSync(override, 'utf8').trim()) {
      entries.push(override);
    }
    edits.push(...entries.map(file => planRule(file, remove, linked ? linkedRule : rule)).filter(Boolean));
  }
  planProjectHooks(root, dest, settings, edits, remove, values['no-compact-hook']);
  if (!linked && (settings.hooksEnabled || (remove && settings.antigravity))) {
    const file = guard(root, global ? '.gemini/config/hooks.json' : '.agents/hooks.json');
    const plan = planAntigravity(file, settings.antigravity, remove, dest);
    if (plan.edit) {
      edits.push(plan.edit);
    }
    settings.antigravity = plan.owner;
  }
  if (!linked) {
    planShortcuts(root, settings, edits, remove);
  }
  if (!remove && JSON.stringify(prior) !== JSON.stringify(settings)) {
    edits.push({ file: scope, exists: configured, original: scopeBytes,
      updated: JSON.stringify(settings, null, 2) + '\n' });
  }
  const addSkill = !linked && !installed && !remove;
  const retireSkill = !linked && installed && remove && prior?.installedFiles;
  if (remove && prior) {
    edits.push({ file: scope, exists: true, original: scopeBytes, removeFile: true });
    const created = edits.find(edit => edit.file === path.join(root, 'AGENTS.md') && prior.createdAgents && !edit.updated);
    if (created) {
      created.removeFile = true;
    }
  }
  if (update) {
    console.log('Session Progress ' + previous + ' → ' + version);
  }
  if (!addSkill && !replace && !retireSkill && !edits.length) {
    console.log(remove ? '未安装。' : '已经安装，无需修改。');
    return;
  }
  const backupRoot = guard(root, global ? '.agents/session-progress/backups' : '.scratch/session-progress-installer');
  const backup = path.join(backupRoot, randomUUID());
  const action = remove ? '停用' : (update ? '更新' : '安装');
  if (linked) {
    console.log((remove ? '停用' : '启用') + '项目自动保存 ' + root);
  } else {
    console.log(action + ' ' + dest);
  }
  if (global) {
    console.log('全局范围只修改当前用户的命令、规则和 Hook，不逐个改项目。');
    console.log('操作备份 ' + backupRoot);
    if (!remove && settings.shared) {
      console.log('共享编号 ' + settings.shared.hub + ' (' + settings.shared.children.join(', ') + ')');
    }
  }
  for (const edit of edits) {
    console.log((edit.removeFile ? '备份并移出 ' : '更新入口 ') + edit.file);
  }
  if (values['dry-run']) {
    console.log('仅预览。');
    return;
  }
  fs.mkdirSync(backup, { recursive: true });
  const ignore = path.join(backupRoot, '.gitignore');
  if (!fs.existsSync(ignore)) {
    fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
  }
  const staging = path.join(backup, 'staging');
  if (addSkill || replace) {
    stageSkill(staging, files, digest);
  }
  const changes = edits.map(({ file, exists, original, updated, backupName, removeFile, bundle, priorDigest }) => {
    const name = backupName ?? path.basename(file);
    const staged = removeFile ? null : path.join(backup, 'new-' + name);
    if (staged && bundle) {
      stageSkill(staged, bundle, settings.shortcuts[name]);
    } else if (staged) {
      fs.writeFileSync(staged, updated, { flag: 'wx', mode: exists ? fs.statSync(file).mode : 0o644 });
    }
    return { file, original, staged, priorDigest, saved: exists ? path.join(backup, name) : null };
  });
  if (addSkill || replace || retireSkill) {
    changes.unshift({ file: dest, saved: installed ? path.join(backup, 'session-progress') : null,
      staged: retireSkill ? null : staging });
  }
  const manifest = changes.map(({ file, saved, staged }) => ({
    path: path.relative(root, file), original: saved && path.basename(saved), removed: !staged,
  }));
  fs.writeFileSync(path.join(backup, 'changes.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  if (replace) {
    check(verifyInstalledVersion(prior, installedFingerprint(dest)) === previous, '安装文件已变化，请重试。');
  }
  applyChanges(changes, backup);
  console.log('安装记录和原件位于 ' + backup);
  console.log('已' + action + '。进度、证据和备份已保留。');
  if (settings.codexHooks?.length) {
    console.log('请在 Codex 设置的 Hooks 页面或 CLI /hooks 中审核并信任新增或变化的检查。');
  }
}

// Stage all replacements before moving the first original. Undo completed moves in reverse order.
function applyChanges(changes, backup) {
  const moves = [];
  function move(from, to) {
    check(!fs.lstatSync(to, { throwIfNoEntry: false }), '目标已变化，请重新运行 ' + to);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    moves.push({ from, to });
  }
  try {
    for (const { file, saved, staged, original, priorDigest } of changes) {
      if (saved) {
        if (priorDigest) {
          check(!fs.lstatSync(file).isSymbolicLink() && installedFingerprint(file) === priorDigest,
            '快捷命令已变化，请重试。' + file);
        }
        check(!original || fs.readFileSync(file).equals(original), '入口已变化，请重新运行 ' + file);
        move(file, saved);
      }
      if (staged) {
        move(staged, file);
      }
    }
  } catch (error) {
    const failures = [];
    for (const { from, to } of moves.reverse()) {
      try {
        check(!fs.lstatSync(from, { throwIfNoEntry: false }), '回退目标已变化 ' + from);
        fs.renameSync(to, from);
      } catch (rollbackError) {
        failures.push(rollbackError.message);
      }
    }
    const status = failures.length ? '回退不完整 ' + failures.join('\n') : '已回退本次切换。';
    throw new Error(error.message + '\n' + status + '\n请核对 ' + backup);
  }
}

try {
  await main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
