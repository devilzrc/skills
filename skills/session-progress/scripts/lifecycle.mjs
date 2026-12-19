import * as fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { userRoot } from './workspace.mjs';
import { recycle } from './recycle.mjs';
import { antigravity } from './antigravity.mjs';

const home = path.resolve(process.env.CODEX_HOME || path.join(userRoot, '.codex'));
const nativeId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Codex moves the same rollout between these two stores. Never open its contents.
function locations(file, id) {
  const match = /^rollout-(\d{4})-(\d\d)-(\d\d)T\d\d-\d\d-\d\d-(.+)\.jsonl$/.exec(file);
  if (!match || !nativeId.test(id) || match[4] !== id) {
    return;
  }
  return {
    active: path.join(home, 'sessions', ...match.slice(1, 4), file),
    archive: path.join(home, 'archived_sessions', file),
  };
}

function present(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) {
    return false;
  }
  if (!stat.isFile() || path.relative(fs.realpathSync(home), fs.realpathSync(file)) !== path.relative(home, file)) {
    throw new Error('会话路径异常。');
  }
  return true;
}

export function observe(thread, hash) {
  if (!thread?.path || !nativeId.test(thread.id)) {
    return;
  }
  const file = path.basename(thread.path);
  const paths = locations(file, thread.id);
  try {
    if (paths && Object.values(paths).some(p => path.relative(p, thread.path) === '' && present(p))) {
      return { file, profile: hash(home) };
    }
  } catch {
    // An unavailable local store must not interrupt saving a checkpoint.
  }
}

function visible(paths) {
  const active = present(paths.active);
  const archived = present(paths.archive);
  if (active && archived) {
    return 'unknown';
  }
  if (active) {
    return 'active';
  }
  return archived ? 'archive' : null;
}

async function missing(client, id) {
  try {
    await client.read(id);
    return false;
  } catch (error) {
    return ['thread not loaded: ' + id, 'thread not found: ' + id].includes(error.message);
  }
}

// Antigravity has an archive bit, but a missing row is not proof of deletion.
function antigravityState(ctx, info, dirs) {
  try {
    const client = antigravity(info.threadId);
    dirs?.add(client.root);
    const thread = client.read(info.threadId, false);
    if (ctx.boundSession(thread.id) === String(info.id) && ctx.inScope(thread) && thread.archived !== null) {
      return thread.archived ? 'archive' : 'active';
    }
  } catch {
    // Retry when a local index is available again.
  }
  return 'unknown';
}

async function inspect(ctx, info, connect, dirs) {
  const id = info.threadId;
  if (id?.startsWith('ag:')) {
    return antigravityState(ctx, info, dirs);
  }
  if (!nativeId.test(id) || ctx.boundSession(id) !== String(info.id)) {
    return 'unknown';
  }
  let proof = info.codex;
  if (!proof) {
    const thread = await (await connect()).read(id);
    if (thread.id !== id || !ctx.inScope(thread)) {
      return 'unknown';
    }
    proof = observe(thread, ctx.hash);
  }
  if (!proof || proof.profile !== ctx.hash(home)) {
    return 'unknown';
  }
  const paths = locations(proof.file, id);
  if (!paths) {
    return 'unknown';
  }
  for (const p of Object.values(paths)) {
    dirs.add(path.dirname(p));
  }
  let state = visible(paths);
  if (!state && proof.deleted) {
    return 'deleted';
  }
  if (!state) {
    // A list omission, session shutdown, server outage or a move in flight is not a deletion.
    if (!fs.statSync(path.join(home, 'sessions')).isDirectory()) {
      return 'unknown';
    }
    const client = await connect();
    if (!await missing(client, id)) {
      return 'unknown';
    }
    await delay(250);
    if (!await missing(client, id) || visible(paths)) {
      return 'unknown';
    }
    state = 'deleted';
  }
  if (state !== 'unknown' && (!info.codex || Boolean(proof.deleted) !== (state === 'deleted'))) {
    info.codex = { file:proof.file, profile:proof.profile, deleted:state === 'deleted' };
  }
  return state;
}

function members(ctx) {
  const groups = new Map();
  for (const name of fs.readdirSync(ctx.sessions)) {
    if (!/^[1-9]\d*(?:-[1-9]\d*)?\.json$/.test(name)) {
      continue;
    }
    const file = ctx.recordPath(name.slice(0,-5));
    const text = fs.readFileSync(file, 'utf8');
    const info = JSON.parse(text);
    if (info.workspace !== ctx.workspace) {
      continue;
    }
    if (name !== info.id + '.json' || !Number.isSafeInteger(info.task) || info.task < 1) {
      throw new Error('进度索引损坏，请先核对。');
    }
    if (!groups.has(info.task)) {
      groups.set(info.task, []);
    }
    groups.get(info.task).push({ file, text, info });
  }
  for (const [task, group] of groups) {
    const counter = ctx.checkPath(path.join(ctx.sessions, task + '-last'));
    const count = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;
    const suffixes = group.filter(row => String(row.info.id).includes('-'));
    // A missing binding or index row must never be mistaken for a deleted chat.
    if (count !== suffixes.length || suffixes.some(row => !String(row.info.id).startsWith(task + '-'))) {
      groups.delete(task);
    }
  }
  return groups;
}

function aggregate(group) {
  if (group.some(row => row.state === 'active')) {
    return 'active';
  }
  if (group.some(row => row.state === 'unknown')) {
    return null;
  }
  return group.every(row => row.state === 'deleted') ? 'recycle' : 'archive';
}

function stillCurrent(ctx, {info, state}) {
  if (state === 'unknown') {
    return true;
  }
  if (info.threadId?.startsWith('ag:')) {
    return antigravityState(ctx, info) === state;
  }
  const paths = locations(info.codex.file, info.threadId);
  return ctx.boundSession(info.threadId) === String(info.id) && (visible(paths) ?? 'deleted') === state;
}

export async function reconcile(ctx) {
  const dirs = new Set([home, ctx.sessions]);
  const changes = [];
  let client;
  async function connect() {
    client ??= await ctx.connect();
    return client;
  }
  if (!fs.existsSync(ctx.sessions) || !fs.existsSync(ctx.area)) {
    return { dirs, changes };
  }
  const snapshots = await ctx.locked(() => members(ctx));
  try {
    const plans = [];
    for (const [task, group] of snapshots) {
      if (!group.some(row => nativeId.test(row.info.threadId) || row.info.threadId?.startsWith('ag:'))) {
        continue;
      }
      for (const row of group) {
        const proof = row.info.codex;
        try {
          row.state = await inspect(ctx, row.info, connect, dirs);
          row.changed = proof !== row.info.codex;
        } catch {
          row.state = 'unknown';
        }
      }
      const target = aggregate(group);
      const root = group.find(row => String(row.info.id) === String(task));
      if (!root || group.some(row => row.info.folder !== root.info.folder)) {
        continue;
      }
      const location = ctx.location(root.info);
      const detach = target === 'recycle' && (location || group.every(row => !row.changed));
      const move = location && target && target !== location.state;
      if (detach || move || (location && group.some(row => row.changed))) {
        plans.push({task, group, root, target});
      }
    }
    if (plans.length) {
      await ctx.locked(() => {
        const index = members(ctx);
        for (const plan of plans) {
          const {task, group, root, target} = plan;
          const current = index.get(task);
          if (!current || current.length !== group.length || current.some((r,i) => r.text !== group[i].text) ||
              group.some(row => !stillCurrent(ctx, row))) {
            continue;
          }
          const location = ctx.location(root.info);
          if (target === 'recycle') {
            recycle(ctx, root.info, group, location);
            changes.push({task, from:location?.state ?? 'removed', to:'recycle'});
            continue;
          }
          if (!location) {
            continue;
          }
          for (const row of group) {
            if (row.changed) {
              ctx.write(row.file, JSON.stringify(row.info));
            }
          }
          if (target && target !== location.state) {
            ctx.relocate(location.dir, location[target]);
            changes.push({task, from:location.state, to:target});
          }
        }
      });
    }
  } finally {
    client?.close();
  }
  return { dirs, changes };
}

// Start only from trusted hooks. A short-lived observer handles moves made while
// another chat is open. No login item or permanently installed service is used.
const idle = 30 * 60 * 1000;

function observerPath(ctx) {
  return ctx.checkPath(path.join(ctx.sessions, 'observer-' + ctx.hash(ctx.workspace + '\0' + home)));
}

export function startObserver(ctx, script) {
  if (!fs.existsSync(ctx.area) || !fs.existsSync(ctx.sessions)) {
    return;
  }
  const lease = observerPath(ctx);
  try {
    const pid = Number(fs.readFileSync(lease, 'utf8'));
    if (Number.isSafeInteger(pid) && pid > 0) {
      process.kill(pid, 0);
      fs.utimesSync(lease, new Date(), new Date());
      return;
    }
  } catch (error) {
    if (error.code === 'ESRCH') {
      fs.unlinkSync(lease);
    } else if (error.code !== 'ENOENT') {
      return;
    }
  }
  const child = spawn(process.execPath, [script, 'observe-sessions'], {
    cwd:ctx.workspace, windowsHide:true, detached:true, stdio:'ignore',
  });
  child.on('error', () => {});
  child.unref();
}

export async function observeSessions(ctx, script) {
  if (!fs.existsSync(ctx.sessions) || !fs.existsSync(ctx.area)) {
    return;
  }
  const lease = observerPath(ctx);
  try {
    fs.writeFileSync(lease, String(process.pid), {flag:'wx',mode:0o600});
  } catch {
    return;
  }
  const watched = new Map();
  let pending;
  let running = false;
  let rerun = false;
  let stopped = false;
  const queue = () => {
    if (stopped) {
      return;
    }
    clearTimeout(pending);
    pending = setTimeout(refresh, 350);
  };
  const modified = fs.statSync(script).mtimeMs;
  function finish() {
    if (stopped) {
      return;
    }
    stopped = true;
    clearTimeout(pending);
    clearInterval(timer);
    for (const watcher of watched.values()) {
      watcher.close();
    }
    if (fs.existsSync(lease) && fs.readFileSync(lease,'utf8') === String(process.pid)) {
      fs.unlinkSync(lease);
    }
  }
  async function refresh() {
    if (running) {
      rerun = true;
      return;
    }
    running = true;
    try {
      const { dirs } = await reconcile(ctx);
      if (stopped) {
        return;
      }
      for (const [folder, watcher] of watched) {
        if (!dirs.has(folder)) {
          watcher.close();
          watched.delete(folder);
        }
      }
      for (const folder of dirs) {
        if (watched.has(folder) || !fs.existsSync(folder)) {
          continue;
        }
        const watcher = fs.watch(folder, (event, name) => {
          if (folder === ctx.sessions && (name === path.basename(lease) || /^\d+(-\d+)?\.json$/.test(name)) ||
              folder === home && name === 'archived_sessions' ||
              name === 'conversation_summaries.db' || name === 'conversation_summaries.db-wal' ||
              event === 'rename' && name?.startsWith('rollout-')) {
            queue();
          }
        });
        watcher.on('error', () => { watcher.close(); watched.delete(folder); });
        watched.set(folder, watcher);
      }
    } catch {
      // A later hook or periodic check retries unavailable metadata.
    } finally {
      running = false;
      if (rerun) {
        rerun = false;
        queue();
      }
    }
  }
  let ticks = 0;
  const timer = setInterval(() => {
    try {
      if (Date.now() - fs.statSync(lease).mtimeMs >= idle || fs.statSync(script).mtimeMs !== modified) {
        finish();
      } else if (++ticks % 6 === 0) {
        queue();
      }
    } catch {
      finish();
    }
  }, 5000);
  await refresh();
}
