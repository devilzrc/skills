import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { connectCodex } from './codex.mjs';
import { workspaceKey } from './workspace.mjs';

function check(ok, reason) {
  if (!ok) {
    throw new Error(reason);
  }
}

const read = file => fs.readFileSync(file, 'utf8');
const numeric = (a, b) => a - b;

// Keep unrelated workspaces' numbers reserved. A legacy numeric alias becomes a suffix.
function collect(ctx, deletedThrough) {
  const { sessions, workspace, checkPath, lookup, hash } = ctx;
  const reserved = new Set();
  const tasks = new Map();
  const bindings = new Map();
  const index = new Map();
  for (const name of fs.readdirSync(sessions).sort()) {
    if (!/^(\d+(-\d+)?\.json|thread-[a-f0-9]{20}|(\d+-)?last)$/.test(name)) {
      continue;
    }
    const data = read(checkPath(path.join(sessions, name)));
    index.set(name, data);
    if (name.startsWith('thread-')) {
      check(!bindings.has(data), '同一编号存在多条绑定，请核对 ' + data);
      bindings.set(data, name);
    } else if (name.endsWith('.json')) {
      const info = JSON.parse(data);
      check(name === info.id + '.json' && /^[1-9]\d*(-[1-9]\d*)?$/.test(String(info.id)) &&
        Number.isSafeInteger(info.task) && info.task > 0, '会话索引损坏 ' + name);
      if (workspaceKey(info.workspace) !== workspace) {
        reserved.add(info.task);
        reserved.add(Number(String(info.id).split('-')[0]));
        continue;
      }
      if (!tasks.has(info.task)) {
        tasks.set(info.task, []);
      }
      tasks.get(info.task).push(info);
    }
  }

  // Recycled groups have already left this index. Mixed groups with a deleted
  // chat keep their number because the missing title cannot be verified.
  for (const [task, members] of tasks) {
    check(!members.every(info => info.codex?.deleted), '旧版回收资料尚未迁移，请先运行 sync-sessions 再预览。');
    if (members.some(info => info.codex?.deleted)) {
      reserved.add(task);
      for (const info of members) {
        reserved.add(Number(String(info.id).split('-')[0]));
      }
      tasks.delete(task);
    }
  }
  let next = 0;
  const groups = [];
  for (const task of [...tasks.keys()].sort(numeric)) {
    const members = tasks.get(task);
    const snapshot = lookup(task);
    check(snapshot.info.task === task && members.every(m => m.folder === snapshot.info.folder),
      '任务目录不一致 ' + task);
    const retire = task <= deletedThrough;
    if (!retire) {
      do {
        next++;
      } while (reserved.has(next));
    }
    let last = Number(index.get(task + '-last') || 0);
    check(Number.isSafeInteger(last) && last >= 0, '续接计数异常 ' + task);
    for (const { id } of members) {
      if (String(id).includes('-')) {
        check(String(id).startsWith(task + '-'), '续接编号与任务不符 ' + id);
        last = Math.max(last, Number(id.split('-')[1]));
      }
    }
    const ids = new Map([[String(task), next]]);
    for (const { id } of members.sort((a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true }))) {
      if (String(id) !== String(task)) {
        const suffix = String(id).split('-')[1] || ++last;
        ids.set(String(id), next + '-' + suffix);
      }
    }
    if (retire || members.some(m => String(m.id) !== String(ids.get(String(m.id))))) {
      const folder = snapshot.info.folder.replace(/^\d+/, String(next));
      groups.push({ task, next: retire ? null : next, folder, members, ids, last, snapshot });
    }
  }
  const high = Math.max(next, ...reserved);
  const revision = hash(JSON.stringify([[...index], groups.map(g =>
    [g.task, g.next, g.snapshot.fileName, g.snapshot.rev])]));
  return { groups, high, revision, bindings, index };
}

function titleFor(name, info, newId) {
  check(typeof name === 'string' && name.trim(), '标题为空，无法安全回退 ' + info.id);
  const prefix = name.match(/^\[(\d+(?:-\d+)?)\]\s*/);
  check(!prefix || prefix[1] === String(info.id), '标题编号和绑定不同 ' + info.id);
  let body = name.slice(prefix?.[0].length ?? 0);
  if (info.from && body === info.title + '（续' + info.from + '）') {
    body = info.title;
  }
  return '[' + newId + '] ' + body;
}

async function resolveTitles(ctx, state, client, supplied) {
  const { workspace } = ctx;
  const key = id => path.basename(ctx.bindingPath(id));
  const legacy = new Map();
  for (const id of supplied) {
    legacy.set(key(id), id);
  }
  const rows = state.groups.flatMap(group => group.members.map(info => ({
    info, target: group.next === null ? null : group.ids.get(String(info.id)),
    binding: state.bindings.get(String(info.id)),
  })));
  if (rows.some(r => !r.info.threadId && r.binding && !legacy.has(r.binding))) {
    // Older versions stored only a hash of the client thread ID.
    for await (const thread of client.threads()) {
      legacy.set(key(thread.id), thread.id);
    }
  }
  const changes = [];
  for (const { info, target, binding } of rows) {
    check(!info.threadId?.startsWith('ag:'),
      '涉及 Antigravity 会话，无法安全同步侧栏标题，未重新编号。');
    const id = info.threadId || legacy.get(binding);
    if (!id) {
      check(target === null, '会话 ' + info.id + ' 缺少可核验的客户端绑定，不能只改本地编号。');
      continue;
    }
    check(key(id) === binding, '会话绑定不一致 ' + info.id);
    let thread;
    try {
      thread = await client.read(id);
    } catch (error) {
      if (target === null && /^thread (not loaded|not found):/i.test(error.message)) {
        continue;
      }
      throw error;
    }
    check(target !== null, '会话 ' + info.id + ' 仍可读取，不能当成已删除。');
    const rel = path.relative(workspace, thread.cwd);
    check(thread.id === id && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep),
      '客户端会话不属于当前工作副本 ' + info.id);
    const after = titleFor(thread.name, info, target);
    if (after !== thread.name) {
      changes.push({ id, before: thread.name, after });
    }
  }
  return changes;
}

function updateSummary(text, group) {
  const map = id => group.ids.get(id) ?? id;
  return text.replace(/^任务 (\d+) · 上次保存于会话 (\d+(?:-\d+)?) · /m,
    (_, task, id) => '任务 ' + map(task) + ' · 上次保存于会话 ' + map(id) + ' · ')
    .replace(/(\bevidence[\\/])(\d+(?:-\d+)?)(?=[\\/])/g, (_, prefix, id) => prefix + map(id));
}

// Stage small metadata, then move task folders and evidence without copying large files.
// Every rename is reversible, including when a new number overlaps another old number.
function prepare(ctx, state, changes) {
  const { store, sessions, checkPath } = ctx;
  const backup = checkPath(path.join(store, '.renumber', randomUUID()));
  const take = [];
  const put = [];
  const sourceFiles = new Set();
  const targets = new Set();
  const original = file => path.join(backup, 'original', path.relative(store, file));
  function takeFile(file) {
    checkPath(file);
    check(!sourceFiles.has(file), '重复迁移 ' + file);
    sourceFiles.add(file);
    take.push([file, original(file)]);
    return original(file);
  }
  function stage(file, text) {
    const pending = path.join(backup, 'new', String(put.length));
    fs.writeFileSync(pending, text, { flag: 'wx', mode: 0o600 });
    put.push([pending, file]);
  }
  function keepIndex(name) {
    const file = path.join(sessions, name);
    for (const entry of [file, file + '.bak']) {
      if (fs.existsSync(checkPath(entry))) {
        takeFile(entry);
      }
    }
  }
  fs.mkdirSync(path.join(backup, 'new'), { recursive: true });
  const incoming = [];
  for (const g of state.groups) {
    const src = path.dirname(g.snapshot.fileName);
    const dst = path.join(path.dirname(src), g.folder);
    for (const info of g.members) {
      const id = String(info.id);
      const newId = g.ids.get(id);
      keepIndex(id + '.json');
      const binding = state.bindings.get(id);
      if (binding) {
        keepIndex(binding);
      }
      if (g.next === null) {
        continue;
      }
      const from = info.from == null ? null : g.ids.get(String(info.from));
      check(from !== undefined, '续接来源缺失 ' + id);
      const updated = { ...info, id: newId, task: g.next, folder: g.folder, from };
      stage(path.join(sessions, newId + '.json'), JSON.stringify(updated));
      if (binding) {
        stage(path.join(sessions, binding), String(newId));
      }
      const evidence = checkPath(path.join(src, 'evidence', id));
      if (fs.existsSync(evidence)) {
        incoming.push([takeFile(evidence), path.join(dst, 'evidence', String(newId))]);
      }
    }
    keepIndex(g.task + '-last');
    if (g.next !== null) {
      if (g.last) {
        stage(path.join(sessions, g.next + '-last'), String(g.last));
      }
      for (const name of ['progress.md', 'progress.md.bak']) {
        const file = checkPath(path.join(src, name));
        if (fs.existsSync(file)) {
          takeFile(file);
          stage(path.join(dst, name), updateSummary(read(file), g));
        }
      }
    }
    const held = path.join(backup, 'folders', String(g.task));
    sourceFiles.add(src);
    take.push([src, held]);
    if (g.next !== null) {
      incoming.unshift([held, dst]);
    }
  }
  keepIndex('last');
  stage(path.join(sessions, 'last'), String(state.high));
  const moves = [...take, ...incoming, ...put];
  for (const [, dest] of moves) {
    checkPath(dest);
    // A retired task may have exactly the same slug as its replacement.
    let owner = dest;
    while (owner !== store && !sourceFiles.has(owner) && path.dirname(owner) !== owner) {
      owner = path.dirname(owner);
    }
    check(!targets.has(dest) && (!fs.existsSync(dest) || sourceFiles.has(owner)), '目标已占用 ' + dest);
    targets.add(dest);
  }
  fs.writeFileSync(path.join(backup, 'plan.json'), JSON.stringify({ changes, moves }, null, 2), { mode: 0o600 });
  return { backup, moves };
}

async function apply(ctx, state, client, changes, deletedThrough) {
  const { backup, moves } = prepare(ctx, state, changes);
  const attempted = [];
  const completed = [];
  try {
    for (const change of changes) {
      check((await client.read(change.id)).name === change.before, '客户端标题已变化，请重新预览。');
      attempted.push(change);
      await client.rename(change.id, change.after);
      check((await client.read(change.id)).name === change.after, '客户端标题回读失败 ' + change.before);
    }
    check(collect(ctx, deletedThrough).revision === state.revision, '改名期间进度发生变化，请重新预览。');
    for (const [src, dst] of moves) {
      ctx.checkPath(src);
      ctx.checkPath(dst);
      check(!fs.existsSync(dst), '迁移目标被占用 ' + dst);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.renameSync(src, dst);
      completed.push([src, dst]);
    }
    for (const { id, after } of changes) {
      check((await client.read(id)).name === after, '最终标题与预览不符 ' + after);
    }
    fs.writeFileSync(path.join(backup, 'complete'), 'ok\n', { flag: 'wx' });
    return backup;
  } catch (error) {
    const errors = [];
    for (const [src, dst] of completed.reverse()) {
      try {
        check(!fs.existsSync(src), '原路径已占用 ' + src);
        fs.renameSync(dst, src);
      } catch (e) {
        errors.push(e.message);
      }
    }
    for (const { id, before, after } of attempted.reverse()) {
      try {
        const { name } = await client.read(id);
        if (name !== before) {
          check(name === after, '会话已被外部改名 ' + id);
          await client.rename(id, before);
          check((await client.read(id)).name === before, '原标题未恢复 ' + id);
        }
      } catch (e) {
        errors.push(e.message);
      }
    }
    const status = errors.length ? '回退未完成，请核对 ' + backup + ' ' + errors.join(' / ') : '已撤回本次变更';
    throw new Error(error.message + '。' + status);
  }
}

export async function renumber(ctx, args) {
  const { values } = parseArgs({ args, options: {
    apply: { type: 'string' }, 'deleted-through': { type: 'string' }, thread: { type: 'string', multiple: true },
  } });
  const deletedThrough = Number(values['deleted-through'] ?? 0);
  check(Number.isSafeInteger(deletedThrough) && deletedThrough >= 0, '已删除的任务号上限无效。');
  if (!fs.existsSync(ctx.sessions)) {
    console.log('当前工作区没有进度记录。');
    return;
  }
  const run = async () => {
    const state = collect(ctx, deletedThrough);
    const groups = state.groups.map(g => [g.task, g.next]);
    if (!groups.length && state.high === Number(state.index.get('last') || 0)) {
      console.log('本地编号已经连续。回收资料不占用任务号。');
      return;
    }
    const client = await connectCodex();
    try {
      const changes = await resolveTitles(ctx, state, client, values.thread ?? []);
      const token = ctx.hash(JSON.stringify([state.revision, deletedThrough, changes]));
      const preview = { tasks: groups, titles: changes.map(c => [c.before, c.after]), next: state.high + 1 };
      if (values.apply === undefined) {
        console.log(JSON.stringify({ ...preview, token }));
        return;
      }
      check(values.apply === token, '预览已过期，请重新预览任务和会话名。');
      const backup = await apply(ctx, state, client, changes, deletedThrough);
      console.log(JSON.stringify({ ...preview, verified: changes.length, backup }));
    } finally {
      client.close();
    }
  };
  return values.apply === undefined ? run() : ctx.locked(run);
}
