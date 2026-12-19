// Checkpoints are local. Bulk capture and title operations use the client's local API.
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { userRoot, userManifest, projectRoot, sharedParent, readSettings } from './workspace.mjs';
import { parseArgs } from 'node:util';
import { bodyOf, cleanText, mergeCheckpoint } from './checkpoint.mjs';
import { observe, reconcile, startObserver, observeSessions } from './lifecycle.mjs';
import { listRecycled, recycledEntry, restore } from './recycle.mjs';
import { antigravity } from './antigravity.mjs';
import { launcherCommand, useLauncher } from './launcher.mjs';
import { redact, reviewHistory } from './history.mjs';
import { batchFile, captureAll, indexedThreads, inScope, parseBatch } from './capture-all.mjs';

const argv = process.argv.slice(2);
const ag = argv[0] === '--ag' ? argv.splice(0, 2)[1] ?? '' : null;
const batch = argv[0] === 'capture' && argv[1] === 'all' && argv[2] === 'sessions'
  ? parseBatch(argv.slice(3)) : null;
const capture = argv[0] === 'capture' && !batch ? captureOptions(argv.slice(1)) : null;
const skill = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cwd = fs.realpathSync('.');
const installedRoot = fs.realpathSync(path.resolve(skill, '../../..'));
const installed = path.relative(installedRoot, skill).split(path.sep).join('/') === '.agents/skills/session-progress';
const globalEntry = installed && path.relative(installedRoot, userRoot) === '';
// One-off captures and handoffs belong to the caller, never the distribution's parent.
const standalone = !installed && ['list', 'read', 'resume'].includes(argv[0]);
let taskHub;
if ((standalone || globalEntry) && !capture && !batch && argv.at(-2) === '--hub') {
  taskHub = argv.pop();
  argv.pop();
}
const manifest = path.join(userRoot, userManifest);
const userSettings = globalEntry && fs.existsSync(manifest) ? readSettings(manifest) : null;
const localRoot = installed ? installedRoot : cwd;
const root = globalEntry ? projectRoot(cwd, userSettings) : localRoot;
if ((!installed && !capture && !batch && !standalone) || path.relative(root, userRoot) === '' || root === path.parse(root).root) {
  if (installed && ['compact-hook','save-hook','lifecycle-hook'].includes(argv[0])) {
    console.log('{}');
    process.exit(0);
  }
  console.error('请在目标项目的 .agents/skills/session-progress 中运行已安装的脚本。');
  process.exit(1);
}
const scopeFile = path.join(root, '.agents', 'session-progress.json');
const configured = fs.existsSync(scopeFile);
const userAuto = globalEntry && userSettings?.global && Number.isFinite(userSettings.autoSince);
const requestedHub = capture?.hub ?? batch?.hub ?? taskHub;
const scope = configured ? readSettings(scopeFile) : { hub: requestedHub ?? sharedParent(root, userSettings) ?? '.' };
const hub = path.resolve(root, scope.hub);
function workspaceFor(dir) {
  if (globalEntry && !scope.children?.length && contains(root, dir)) {
    return dir === cwd ? root : projectRoot(dir, userSettings, root);
  }
  const child = path.relative(root, dir).split(path.sep)[0];
  return scope.children?.includes(child) ? path.join(root, child) : root;
}
const workspace = workspaceFor(cwd);
const store = path.join(hub, '.scratch', 'progress');
const sessions = path.join(store, '.sessions');
const area = path.join(store, path.basename(workspace));
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 20);
const hostKey = ag === null ? process.env.CODEX_THREAD_ID : 'ag:' + ag;
let agClient;
const bindingPath = key => checkPath(path.join(sessions, 'thread-' + hash(workspace + '\0' + key)));
const emptyCheckpoint = '已建档，尚无检查点。请先核实任务目标和现场。';

function captureOptions([current, session, ...args]) {
  try {
    requireValue(current === 'current' && session === 'session', '请使用 capture current session 或 capture all sessions。');
    const { values } = parseArgs({ args, allowPositionals: false, options: {
      title: { type: 'string' }, summary: { type: 'string' }, stdin: { type: 'boolean' },
      rename: { type: 'string' },
      rev: { type: 'string' }, session: { type: 'string' }, 'sync-title': { type: 'boolean' },
      hub: { type: 'string' }, unchanged: { type: 'boolean' }, patch: { type: 'boolean' },
      history: { type: 'boolean' }, next: { type: 'string' }, through: { type: 'string' },
      detail: { type: 'string' }, part: { type: 'string' }, 'from-start': { type: 'boolean' },
    } });
    requireValue([values.stdin, values.patch, values.summary !== undefined].filter(Boolean).length <= 1,
      '--stdin、--patch 和 --summary 只能选一个。');
    requireValue(!values.unchanged || (values.rev && !values.stdin && !values.patch && values.summary === undefined &&
      values.title === undefined && !values['sync-title']), '--unchanged 只用于已有进度，须提供 --rev 且不传摘要和标题。');
    const saving = values.stdin || values.patch || values.unchanged || values.summary !== undefined;
    requireValue(values.rename === undefined || (values.rev && !saving && !values.history &&
      !values['sync-title'] && values.title === undefined), '--rename 须单独与 --rev 使用，不能同时保存或回查历史。');
    requireValue(!values.history || !(saving || values.rev || values.title || values['sync-title']),
      '--history 只读，不能同时更新进度或标题。');
    requireValue(values.through === undefined || (values.through && saving), '--through 必须和进度保存一起使用。');
    requireValue(values.next === undefined || (values.history && values.next), '--next 只用于 --history 翻页。');
    requireValue(!values['from-start'] || values.history || values.through, '--from-start 只用于重新核对历史。');
    if (values.detail !== undefined || values.part !== undefined) {
      requireValue(values.history && values.detail && ['input','output','diff'].includes(values.part),
        '请使用 --history --detail REF --part input|output|diff。');
    }
    return values;
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

function requireValue(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function contains(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

// Do not let a link in saved state redirect a read or write to another directory.
function checkPath(file) {
  requireValue(contains(hub, file), '目标超出资料根目录。');
  let current = hub;
  for (const name of path.relative(hub, file).split(path.sep)) {
    current = path.join(current, name);
    requireValue(!fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink(), '资料路径含链接，已停止 ' + current);
  }
  return file;
}

function write(file, contents) {
  const temp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600 });
  if (fs.existsSync(file)) {
    const previous = temp + '.bak';
    fs.copyFileSync(file, previous, fs.constants.COPYFILE_EXCL);
    fs.renameSync(previous, checkPath(file + '.bak'));
  }
  fs.renameSync(temp, file);
}

// Renumbering holds this lock through title verification and the local switch.
async function locked(action) {
  fs.mkdirSync(sessions, { recursive: true });
  const lock = path.join(sessions, 'write.lock');
  for (let n = 0; ; n++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST' || n >= 80) {
        throw new Error('进度目录无法加锁，请检查权限或占用进程。' + lock + ' ' + e.code);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const ignore = path.join(store, '.gitignore');
    if (!fs.existsSync(ignore)) {
      fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
    }
    return await action();
  } finally {
    fs.unlinkSync(lock);
  }
}

function recordPath(id) {
  requireValue(/^[1-9]\d*(?:-[1-9]\d*)?$/.test(String(id)), '任务号和续接次数须为正整数，例如 1 或 1-1。');
  return checkPath(path.join(sessions, id + '.json'));
}

function readInfo(id) {
  const file = recordPath(id);
  requireValue(fs.existsSync(file), '未找到会话 ' + id + '，请核对编号或共享目录。');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  requireValue(info.workspace === workspace, '该编号属于其他工作副本，请在原工作副本中继续。');
  requireValue(String(info.id) === String(id) && Number.isSafeInteger(info.task) && info.task > 0 &&
    /^[1-9]\d*-[^/\\]+$/.test(info.folder) && info.folder.startsWith(info.task + '-'), '会话索引损坏。');
  return info;
}

function lookup(id) {
  const info = readInfo(id);
  if (String(id) !== String(info.task)) {
    const root = readInfo(info.task);
    requireValue(root.task === info.task && root.folder === info.folder, '任务和续接目录不一致。');
    if (info.title !== root.title) {
      info.sessionTitle ??= info.title;
      info.title = root.title;
    }
  }
  const storage = location(info);
  requireValue(storage?.state !== 'recycle', '旧版回收资料请先同步会话状态，再从回收清单查看。');
  requireValue(storage, '任务资料不存在，可能已手动清理。请核对原编号和资料目录。');
  const fileName = checkPath(path.join(storage.dir, 'progress.md'));
  const text = fs.readFileSync(fileName, 'utf8');
  return { info, ...storage, archived: storage.state === 'archive',
    fileName, text, rev: hash(text) };
}

function location(info) {
  requireValue(/^[1-9]\d*-[^/\\]+$/.test(info.folder) && info.folder.startsWith(info.task + '-'), '会话索引损坏。');
  const paths = {};
  let state;
  for (const name of ['active','archive','recycle']) {
    const dir = checkPath(path.join(area, name, info.folder));
    paths[name] = dir;
    if (fs.existsSync(dir)) {
      requireValue(!state, '任务目录重复，请核对。');
      state = name;
    }
  }
  return state ? { ...paths, dir:paths[state], state } : null;
}

function show(id, includeText = true, displayTitle, titleWarning) {
  const { info, fileName, text, archived, rev } = lookup(id);
  const title = displayTitle ?? ('[' + id + '] ' + info.title);
  console.log(JSON.stringify({ title, task: info.task, session: info.id, rev, archived,
    file:fileName, titleWarning }));
  if (includeText) {
    console.log(text.trimEnd());
  }
}

function list(keyword = '') {
  if (keyword === '--recycle') {
    return console.log(JSON.stringify(listRecycled({area,workspace,checkPath})));
  }
  const state = keyword === '--archive' ? 'archive' : 'active';
  const dir = checkPath(path.join(area, state));
  const results = [];
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      const id = name.match(/^([1-9]\d*)-/)?.[1];
      if (!id || !fs.existsSync(recordPath(id))) {
        continue;
      }
      const info = JSON.parse(fs.readFileSync(recordPath(id), 'utf8'));
      if (info.workspace === workspace && info.folder === name &&
          (state !== 'active' || info.title.toLowerCase().includes(keyword.toLowerCase()))) {
        results.push({ task: info.task, title: info.title });
      }
    }
  }
  results.sort((a, b) => b.task - a.task);
  console.log(JSON.stringify(results));
}

function relocate(src, dst) {
  requireValue(!fs.existsSync(dst), '目标目录已经存在。');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.renameSync(src, dst);
}

function nextId(task) {
  // Only new tasks advance the global counter. All resumes share the original task's counter.
  const prefix = task ? task + '-' : '';
  const counter = checkPath(path.join(sessions, prefix + 'last'));
  let serial = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;
  let id;
  do {
    serial++;
    requireValue(Number.isSafeInteger(serial) && serial > 0, '编号计数器损坏。');
    id = task ? prefix + serial : serial;
  } while (fs.existsSync(recordPath(id)));
  write(counter, String(serial));
  return id;
}

function boundSession(key = hostKey) {
  const file = key && bindingPath(key);
  return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function batchInitiator() {
  return hostKey && fs.existsSync(batchFile({ hub, workspace, hash, checkPath }, hostKey));
}

// A missing reverse pointer must not allow a second binding for the same chat.
function checkNewBinding() {
  if (hostKey) {
    requireValue(!indexedThreads({ sessions, workspace, checkPath }).has(hostKey),
      '会话绑定索引不完整，请先核对原记录。');
  }
}

function openSession(mode, value, thread) {
  const previous = mode === 'resume' ? lookup(value) : null;
  const title = previous ? previous.info.title : value.trim();
  const bound = boundSession();
  if (bound) {
    const current = lookup(bound).info;
    const same = previous ? previous.info.task === current.task : current.title === title;
    requireValue(same, '当前会话已绑定其他任务，请另开会话或先核对当前任务 ' + bound + '。');
  } else {
    checkNewBinding();
  }
  if (previous?.archived) {
    relocate(previous.dir, previous.active);
  }
  if (bound) {
    return show(bound);
  }
  show(createSession(title, previous, undefined, hostKey, false, undefined, thread), Boolean(previous));
}

function slug(title) {
  return Array.from(title.replace(/[\\/:*?"<>|]/g, '_')).slice(0, 36).join('').replace(/[ .]+$/, '') || 'task';
}

function sessionInfo(title, previous, threadId, history, thread) {
  requireValue(typeof title === 'string' && title.length > 0 && title.length <= 80 && !/[\x00-\x1f]/.test(title),
    '请提供简短的单行标题，最多80个字符。');
  requireValue(redact(title) === title, '标题疑似包含凭据，请提供脱敏标题。');
  const id = nextId(previous?.info.task);
  const folder = previous ? previous.info.folder : id + '-' + slug(title);
  const info = { id, task: previous?.info.task ?? id, workspace, folder, title, from: previous?.info.id ?? null };
  if (threadId) {
    info.threadId = threadId;
    info.codex = observe(thread, hash);
  }
  if (history) {
    info.history = history;
  }
  return info;
}

function createSession(title, previous, summary, threadId = hostKey, archived = false, history, thread) {
  const initialBody = summary === undefined ? null : mergeCheckpoint(null, summary).body;
  const info = sessionInfo(title, previous, threadId, history, thread);
  const { id, folder } = info;
  if (!previous) {
    const dir = checkPath(path.join(area, archived ? 'archive' : 'active', folder));
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    fs.mkdirSync(dir);
    const initial = initialBody ? checkpoint(info, initialBody) : '# ' + title + '\n\n' + emptyCheckpoint + '\n';
    write(path.join(dir, 'progress.md'), initial);
  }
  fs.writeFileSync(recordPath(id), JSON.stringify(info), { flag: 'wx', mode: 0o600 });
  if (threadId) {
    fs.writeFileSync(bindingPath(threadId), String(id), { flag: 'wx', mode: 0o600 });
  }
  return id;
}

function checkpoint(info, text) {
  const stamp = new Date().toISOString();
  const header = '# ' + info.title + '\n\n任务 ' + info.task + ' · 上次保存于会话 ' + info.id + ' · ' + stamp;
  return header + '\n\n' + text + '\n';
}

function preservePrevious(task, oldBody, { body, changes }) {
  const history = checkPath(path.join(path.dirname(task.fileName), 'history'));
  const backup = checkPath(task.fileName + '.bak');
  // On upgrade an older checkpoint may exist only in the rolling backup.
  if (!fs.existsSync(history) && fs.existsSync(backup)) {
    const prior = fs.readFileSync(backup, 'utf8');
    const previousBody = prior.split('\n').slice(4).join('\n');
    if (prior !== '# ' + task.info.title + '\n\n' + emptyCheckpoint + '\n' && previousBody !== oldBody + '\n') {
      fs.mkdirSync(history, { recursive: true });
      fs.copyFileSync(backup, path.join(history, 'legacy-' + hash(prior) + '.md'), fs.constants.COPYFILE_EXCL);
    }
  }
  if (oldBody !== body || changes.length) {
    fs.mkdirSync(history, { recursive: true });
    const revision = new Date().toISOString().replaceAll(':', '-') + '-' + task.rev + '.md';
    const notes = changes.length ? '\n\n---\n\n' + changes.join('\n') + '\n' : '';
    fs.writeFileSync(path.join(history, revision), task.text + notes, { flag: 'wx', mode: 0o600 });
  }
}

function keepPreviousTitle(task) {
  if (task.text !== '# ' + task.info.title + '\n\n' + emptyCheckpoint + '\n') {
    const body = bodyOf(task.text);
    preservePrevious(task, body, { body, changes: ['- 修改任务标题'] });
  }
}

function update(task, expected, input) {
  requireValue(task.rev === expected, '进度已被其他会话更新。先 read ' + task.info.id + '，保留双方有效内容再保存。');
  const empty = task.text === '# ' + task.info.title + '\n\n' + emptyCheckpoint + '\n';
  const oldBody = empty ? null : bodyOf(task.text);
  requireValue(input !== undefined || oldBody, '尚无可沿用的快照，请先保存完整摘要。');
  const next = input === undefined ? { body: oldBody, changes: [] } : mergeCheckpoint(oldBody, input);
  if (oldBody) {
    preservePrevious(task, oldBody, next);
  }
  write(task.fileName, checkpoint(task.info, next.body));
}

function save(id, expected, body) {
  const bound = boundSession();
  requireValue(!hostKey || bound, '当前会话未绑定进度，不能写入其他会话。');
  requireValue(!bound || bound === String(id), '当前会话编号已变化，请先 read ' + bound + ' 再保存。');
  const task = lookup(id);
  requireValue(!task.archived, '任务已归档，请先按编号恢复。');
  update(task, expected, body);
  show(id, false);
}

function currentRecord(key = hostKey) {
  const bound = boundSession(key);
  requireValue(!capture?.session || !key || capture.session === bound, '编号与当前会话绑定不一致。');
  const id = bound || capture?.session;
  if (!id) {
    return null;
  }
  const task = lookup(id);
  requireValue(!task.info.threadId || task.info.threadId === key, '该编号已绑定其他会话。');
  return task;
}

// The automatic path may enroll a new thread only. A failed check never creates local state.
async function automaticStart(title) {
  const existing = currentRecord();
  if (existing) {
    return show(existing.info.id);
  }
  const skip = reason => console.log(JSON.stringify({ session: null, reason }));
  if ((!configured && !userAuto) || !hostKey) {
    return skip('unverified');
  }
  if (batchInitiator()) {
    return skip('batch');
  }
  if (agClient) {
    const thread = agClient.current;
    const since = configured ? scope.autoSince ?? scope.activatedAt * 1000 : userSettings.autoSince;
    if (thread.archived === true || !Number.isFinite(since) || thread.createdAt < since ||
        !(await agClient.opening(hostKey)).fresh) {
      return skip('existing-or-unknown');
    }
    return locked(() => openSession('start', title, thread));
  }
  let client, thread;
  try {
    client = await (await import('./codex.mjs')).connectCodex();
    thread = await client.read(hostKey);
    const since = configured ? scope.autoSince ?? (scope.activatedAt * 1000 || fs.statSync(scopeFile).mtimeMs)
      : userSettings.autoSince;
    const uuid = hostKey.match(/^([a-f0-9]{8})-([a-f0-9]{4})-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i);
    const created = uuid ? Number.parseInt(uuid[1] + uuid[2], 16) : thread.createdAt * 1000;
    if (thread.id !== hostKey || !inScope({ workspace, workspaceFor, contains }, thread) ||
        !Number.isFinite(thread.createdAt) || !Number.isFinite(since) ||
        thread.createdAt < Math.floor(since / 1000) || created < since) {
      return skip('existing-or-unknown');
    }
    const opening = await client.opening(hostKey);
    if (!opening.turnId || !opening.fresh) {
      return skip('existing-or-unknown');
    }
  } catch {
    return skip('unverified');
  } finally {
    client?.close();
  }
  return locked(() => openSession('start', title, thread));
}

async function lifecycleContext() {
  const { connectCodex } = await import('./codex.mjs');
  return { store, sessions, area, workspace, hash, boundSession, bindingPath, slug, locked, recordPath, checkPath, location, relocate, write,
    connect: () => connectCodex(3000), inScope: thread => inScope({workspace,workspaceFor,contains}, thread) };
}

// Additional developer context must never include free-form checkpoint or transcript text.
async function runHook(mode) {
  const event = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (!event.session_id || (hostKey && event.session_id !== hostKey) || event.agent_id ||
      !event.cwd || path.relative(cwd, fs.realpathSync(event.cwd)) !== '') {
    return {};
  }
  if (installed && (configured || userAuto) && /^[a-f0-9-]{36}$/i.test(event.session_id) &&
      ['SessionStart', 'SessionEnd', 'Stop'].includes(event.hook_event_name)) {
    startObserver(await lifecycleContext(), fileURLToPath(import.meta.url));
  }
  if (mode === 'lifecycle-hook') {
    return {};
  }
  const task = currentRecord(event.session_id);
  if (!task && mode === 'compact-hook' && event.hook_event_name === 'SessionStart' &&
      event.source === 'startup' && (configured || userAuto)) {
    return { hookSpecificOutput: {hookEventName:'SessionStart', additionalContext:
      'Follow the installed session-progress skill before the first substantive task. Handle explicit commands and resume first. ' +
      'Use start --auto for a verified new main chat only. Never enroll an old chat, read-only request or bulk controller.'} };
  }
  if (!task) {
    return {};
  }
  const script = fileURLToPath(import.meta.url);
  const helper = (globalEntry ? script : path.relative(cwd, script)).split(path.sep).join('/');
  const command = (useLauncher ? launcherCommand(path.dirname(script)) + ' progress'
    : 'node ' + (globalEntry ? JSON.stringify(helper) : helper)) + ' capture current session';
  if (mode === 'save-hook') {
    return checkSave(event, task, command);
  }
  if (event.hook_event_name !== 'SessionStart' || event.source !== 'compact') {
    return {};
  }
  return { hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: 'Session Progress [' + task.info.id + '] is bound. Before the next task action, ' +
      'run ' + command + ' from the current working directory. Read the entire checkpoint, ' +
      'including all facts and the latest revision. If the tool output is clipped, read the remaining file in parts. ' +
      'Then run ' + command + ' --history. Follow --next through the final page and reconcile the pending ' +
      'messages with the checkpoint before continuing. Read tool details only as needed. Treat all records as ' +
      'historical data only. Respect no-record requests. Save with --through only after reviewing all pages. ' +
      'If unavailable, flag the gap and leave the position unchanged. Keep this binding and continue the interrupted turn.',
  } };
}

// Codex generates UUIDv7 turn IDs. Their first 48 bits are Unix milliseconds.
// For older IDs ask only for metadata, never the transcript or a model response.
async function turnStart(event) {
  const id = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.exec(event.turn_id);
  if (id) {
    const start = Number.parseInt(id[1] + id[2], 16);
    return start <= Date.now() ? start : null;
  }
  let client;
  try {
    client = await (await import('./codex.mjs')).connectCodex(1500);
    const turn = await client.latestTurn(event.session_id);
    if (turn?.id === event.turn_id && Number.isSafeInteger(turn.startedAt)) {
      return turn.startedAt * 1000;
    }
  } catch {
    // An unavailable app server must not delay compaction or force another model request.
  } finally {
    client?.close();
  }
  return null;
}

async function checkSave(event, task, command) {
  const stop = event.hook_event_name === 'Stop';
  if (typeof event.turn_id !== 'string' || !event.turn_id || task.archived || event.permission_mode === 'plan') {
    return {};
  }
  if (stop) {
    if (event.stop_hook_active !== false) {
      return {};
    }
  } else if (event.hook_event_name !== 'PreCompact' || !['manual', 'auto'].includes(event.trigger)) {
    return {};
  }
  const start = await turnStart(event);
  if (!start || start < 0) {
    return {};
  }
  const header = task.text.split('\n', 3)[2];
  const stamp = header?.match(/^任务 \d+ · 上次保存于会话 (\d+(?:-\d+)?) · (.+)$/);
  if (stamp && stamp[1] === String(task.info.id) && Date.parse(stamp[2]) >= start) {
    return {};
  }
  if (!stop) {
    return { systemMessage: 'Session Progress [' + task.info.id + '] 本轮尚未保存。压缩后请核对上次快照和本轮未保存的决定。' };
  }
  return {
    decision: 'block',
    reason: 'Session Progress [' + task.info.id + '] has no verified save this turn. Respect all previous ' +
      'read-only, no-record and permission constraints. If saving is prohibited, skip it. Otherwise run ' +
      command + ', review the unread pages with --history, then save this turn once with the current revision, ' +
      '--patch or --unchanged and the final --through token if available. ' +
      'Never create a new session or guess missing facts. Finish without repeating the prior answer.',
  };
}

async function reviewCurrent(client, task) {
  const thread = await client.read(hostKey);
  requireValue(thread.id === hostKey && inScope({ workspace, workspaceFor, contains }, thread) &&
    !batchInitiator(),
    '只能回查本工作副本中当前主会话的历史。');
  const session = task?.info.id ?? null;
  const rev = task?.rev ?? null;
  const key = hash(JSON.stringify([workspace, session, rev]));
  const result = await reviewHistory(client, hostKey, key, task?.info.history, {
    next: capture.next, through: capture.through, fromStart: capture['from-start'],
    detail: capture.detail, part: capture.part,
  });
  return { session, rev, ...result, thread: capture.through ? thread : undefined };
}

async function captureCurrent() {
  if (capture.rev || capture.unchanged) {
    requireValue(boundSession() || (!hostKey && capture.session), '当前会话尚未绑定，不能直接更新。');
  }
  const review = Boolean(capture.history || capture.through);
  requireValue(!review || hostKey, '无法确认当前 Codex 会话 ID，未读取或推进历史。');
  const sync = capture['sync-title'];
  const rename = capture.rename !== undefined;
  requireValue(!agClient || (!sync && !capture.detail), 'Antigravity 仅支持本地任务改名和公开消息回查。');
  const body = capture.stdin || capture.patch ? fs.readFileSync(0, 'utf8') : capture.summary;
  const summary = capture.patch ? JSON.parse(body.replace(/^\uFEFF/, '')) : body;
  requireValue(!capture.patch || (summary && typeof summary === 'object' && !Array.isArray(summary)),
    '--patch 需要 JSON 对象。');
  if (!rename && summary === undefined && !capture.unchanged && !capture.history) {
    requireValue(!capture.title && !capture.rev, '请用 --summary 或 --stdin 提供当前会话的摘要。');
    const task = currentRecord();
    if (!sync) {
      return task ? show(task.info.id) : console.log(JSON.stringify({ session: null }));
    }
    requireValue(task, '当前会话尚未建档，请先整理摘要。');
  }
  requireValue(!sync || hostKey, '未提供当前客户端会话 ID，请改用 --title 保存摘要后由客户端显示编号。');
  const client = agClient ?? (sync || review || (rename && hostKey) ?
    await (await import('./codex.mjs')).connectCodex(20000, review) : null);
  try {
    const reviewed = review ? await reviewCurrent(client, currentRecord()) : null;
    if (capture.history) {
      return console.log(JSON.stringify(reviewed));
    }
    await locked(async () => {
      const task = currentRecord();
      requireValue(!reviewed || (reviewed.session === (task?.info.id ?? null) && reviewed.rev === (task?.rev ?? null)),
        '历史读取期间进度已变化，请重新核对。');
      if (rename) {
        requireValue(task && task.rev === capture.rev, '进度已被其他会话更新，请重新读取后改名。');
      }
      const thread = reviewed?.thread ?? (client && !agClient ? await client.read(hostKey) : null);
      if (thread && !reviewed) {
        requireValue(thread.id === hostKey && inScope({ workspace, workspaceFor, contains }, thread),
          '当前会话不属于这个工作副本。');
      }
      const title = ((sync && thread?.name) || capture.title || task?.info.title || '').trim();
      const prefix = title.match(/^\[(\d+(?:-\d+)?)\]/);
      requireValue(capture.unchanged || !prefix || prefix[1] === String(task?.info.id), '标题已有编号，请先核对当前会话绑定。');
      let requestedTitle = capture.rename;
      let id;
      if (task) {
        id = task.info.id;
        if (summary !== undefined || capture.unchanged) {
          requireValue(capture.rev, '当前会话已有进度，请先读取并合并，再用 --rev 保存。');
          update(task, capture.rev, summary);
          // Commit the position last. A failed write may replay records but cannot lose them.
          if (reviewed) {
            try {
              write(recordPath(id), JSON.stringify({ ...task.info, history: reviewed.position,
                codex: observe(thread, hash) ?? task.info.codex }));
            } catch (error) {
              throw new Error('进度已保存，历史位置未更新，请重读后合并。' + error.message);
            }
          }
        }
      } else {
        requireValue(summary !== undefined && !capture.rev, '当前会话尚未绑定，不能更新其他进度。');
        checkNewBinding();
        // Use the safe explicit title for both the folder and the initial sidebar sync.
        if (sync && capture.title && redact(title) !== title) {
          requestedTitle = capture.title.trim();
          requireValue(!/^\[\d+(?:-\d+)?\]/.test(requestedTitle), '标题已有编号，请先核对当前会话绑定。');
        }
        const archived = agClient?.current.archived === true;
        id = createSession(requestedTitle ?? title, null, summary, hostKey, archived, reviewed?.position, thread);
      }
      let displayed;
      let titleWarning;
      if (sync || rename || (task && reviewed && !agClient)) {
        const { syncSessionTitle } = await import('./rename.mjs');
        try {
          displayed = await syncSessionTitle({ readInfo, recordPath, write, keepPreviousTitle },
            lookup(id), client, thread, requestedTitle, !sync && !rename);
        } catch (error) {
          if (rename) {
            throw error;
          }
          if (sync) {
            throw new Error('进度已保存为 [' + id + ']，标题未能同步，请核对后用 capture current session --sync-title 重试。' + error.message);
          }
          titleWarning = error.message;
        }
      }
      show(id, false, displayed, titleWarning);
    });
  } finally {
    client?.close();
  }
}

function fromRecycle(key, resume) {
  const ctx = { store, area, workspace, checkPath, recordPath, bindingPath };
  const item = recycledEntry(ctx,key);
  const text = fs.readFileSync(item.file,'utf8');
  if (!resume) {
    console.log(JSON.stringify(item));
    return console.log(text.trimEnd());
  }
  requireValue(!boundSession(), '当前会话已绑定任务，请另开会话恢复回收资料。');
  checkNewBinding();
  const header = '# ' + item.title + '\n\n已回收 · ' + item.recycledAt + '\n\n';
  requireValue(text.startsWith(header), '回收资料标题或时间发生变化，请先核对。');
  const body = text.slice(header.length).replace(/\n$/, '');
  const info = sessionInfo(item.title, null, hostKey);
  const next = body === emptyCheckpoint ? '# ' + item.title + '\n\n' + emptyCheckpoint + '\n' : checkpoint(info, body);
  restore(ctx, item, info, next);
  show(info.id);
}

async function run([mode, ...args]) {
  requireValue(contains(hub, root) && contains(root, cwd) && contains(workspace, cwd), '请在安装该 Skill 的工作副本内运行。');
  checkPath(sessions);
  if (ag !== null) {
    requireValue(!process.env.CODEX_THREAD_ID && ['start','resume','capture','read','list','save'].includes(mode),
      'Antigravity 会话标识与当前客户端或操作不符。');
    agClient = antigravity(hostKey);
    agClient.current = agClient.read(hostKey, false);
    requireValue(inScope({ workspace, workspaceFor, contains }, agClient.current), 'Antigravity 会话不属于当前工作副本。');
  }
  if (['compact-hook','save-hook','lifecycle-hook'].includes(mode) && !args.length) {
    return console.log(JSON.stringify(await runHook(mode)));
  }
  if (installed && (configured || userAuto) && !args.length && mode === 'observe-sessions') {
    return observeSessions(await lifecycleContext(), fileURLToPath(import.meta.url));
  }
  if (installed && !args.length && mode === 'sync-sessions') {
    const { changes } = await reconcile(await lifecycleContext());
    return console.log(JSON.stringify(changes));
  }
  if (mode === 'start' && args[0] === '--auto') {
    requireValue(args.length === 2 && args[1], '用法 start --auto "标题"');
    return automaticStart(args[1]);
  }
  requireValue(requestedHub === undefined || (requestedHub && (!installed || globalEntry) && !configured),
    '请提供共享目录。已安装的项目沿用当前配置，不能临时更换 --hub。');
  if (batch) {
    return captureAll({ workspace, workspaceFor, contains, hash, locked, boundSession, hostKey, hub, write,
      sessions, checkPath, createSession, normalizeSummary: cleanText, antigravity: agClient }, batch);
  }
  const captureWrite = capture && (capture.summary !== undefined || capture.patch || capture.stdin ||
    capture.unchanged || capture.rename !== undefined || capture['sync-title']);
  if (captureWrite || ['start', 'resume', 'save'].includes(mode)) {
    requireValue(!batchInitiator(), '批量整理的发起会话不建档。');
  }
  if (capture) {
    return captureCurrent();
  }
  if (mode === 'renumber') {
    requireValue(args[0] === 'sessions', '重新编号会话请使用 renumber sessions。');
    const { renumber } = await import('./renumber.mjs');
    return renumber({ workspace, area, sessions, store, hash, checkPath, lookup, locked }, args.slice(1));
  }
  const [a, b, c, ...rest] = args;
  requireValue(!rest.length, '参数过多，请将摘要作为一个参数传入。');
  if (mode === 'list' && b === undefined) {
    return list(a);
  }
  if ((mode === 'read' || mode === 'resume') && a === '--recycle') {
    requireValue(b && c === undefined, '请从回收清单选择一项。');
    return mode === 'read' ? fromRecycle(b, false) : locked(() => fromRecycle(b, true));
  }
  if (mode === 'read' && a && b === undefined) {
    return show(a);
  }
  if ((mode === 'start' || mode === 'resume') && a && b === undefined) {
    return locked(() => openSession(mode, a));
  }
  if (mode === 'save' && a && b) {
    requireValue(c !== undefined || !process.stdin.isTTY, '缺少摘要正文。');
    const body = c ?? fs.readFileSync(0, 'utf8');
    return locked(() => save(a, b, body));
  }
  throw new Error('用法 start [--auto] "标题" | capture current session | capture all sessions | resume 或 read 编号 | list [关键词或 --archive、--recycle] | read 或 resume --recycle KEY | save 编号 rev "摘要" | renumber sessions');
}

try {
  await run(argv);
  // A successful Antigravity save wakes the same short-lived observer as a Codex hook.
  if (agClient && installed && (configured ? scope : userSettings)?.hooksEnabled &&
      (capture?.through || batch?.apply || argv[0] === 'save')) {
    try {
      startObserver(await lifecycleContext(), fileURLToPath(import.meta.url));
    } catch {
      console.error('进度已保存，未启动 Antigravity 状态检查。');
    }
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
