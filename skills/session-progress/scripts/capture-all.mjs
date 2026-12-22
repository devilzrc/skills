import * as fs from 'node:fs';
import path from 'node:path';
import { redact, reviewHistory } from './history.mjs';
import { parseArgs } from 'node:util';
import { withFileLock, workspaceIndex, workspaceKey } from './workspace.mjs';
import { rolloutArchived } from './lifecycle.mjs';

const batchSize = 5;
const pageSize = 20;
// Numeric prefixes are presentation only. Identity always comes from the progress index.
const titleBody = text => (text || '').replace(/^(?:\[\d+(?:-\d+)?\]\s*)+/, '').trim();

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

export function parseBatch(args) {
  try {
    const { values } = parseArgs({ args, allowPositionals: false, options: {
      hub: { type: 'string' }, offset: { type: 'string' },
      confirm: { type: 'string', multiple: true }, status: { type: 'boolean' },
      read: { type: 'string', multiple: true }, apply: { type: 'boolean' }, stdin: { type: 'boolean' },
      'small-page': { type: 'boolean' },
      'sync-archived': { type: 'boolean' }, archive: { type: 'boolean' }, unarchived: { type: 'boolean' },
      'sync-titles': { type: 'boolean' }, 'retry-title': { type: 'string', multiple: true },
      detail: { type: 'string' }, part: { type: 'string' },
    } });
    check(!values.archive || !values.unarchived, '归档和未归档只能选择一个范围。');
    check([values.confirm, values.status, values.read, values.apply, values['retry-title']].filter(Boolean).length <= 1,
      '请单独使用 --confirm、--status、--read、--apply 或 --retry-title。');
    check(Boolean(values.apply) === Boolean(values.stdin),
      '读取用 --read KEY，保存用 --apply --stdin。');
    check(!values['sync-archived'] || values.apply, '临时取消归档改名只在已确认的保存批次中使用。');
    check(!values.read || values.read.length <= batchSize, '每批最多读取 5 项。');
    check(!values['small-page'] || values.read, '--small-page 只用于 --read 回查。');
    if (values['retry-title']) {
      check(values['retry-title'].length <= batchSize,
        '单独用 --retry-title KEY 重试本批标题，每批最多 5 项。');
    }
    check(values.offset === undefined || (!values.read && !values.apply && !values.confirm && !values['retry-title'] &&
      /^\d+$/.test(values.offset) && Number.isSafeInteger(Number(values.offset))), '--offset 只用于预览或进度分页。');
    if (values.detail !== undefined || values.part !== undefined) {
      check(values.read?.length === 1 && values.detail && ['input', 'output', 'diff'].includes(values.part),
        '请为一条已预览的会话指定 --read KEY --detail REF --part input|output|diff。');
    }
    if (values.apply) {
      check(!process.stdin.isTTY, '请从标准输入提供已确认的摘要。');
      values.rows = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
      check(Array.isArray(values.rows) && values.rows.length > 0 && values.rows.length <= batchSize &&
        values.rows.every(row => typeof row?.ticket === 'string'), '每批提交 1 到 5 项，每项都需要 ticket。');
    }
    return values;
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

export function inScope(ctx, thread) {
  const { cwd, source, ephemeral, parentThreadId } = thread;
  if (!cwd || !path.isAbsolute(cwd) || !ctx.contains(ctx.workspace, cwd) || ephemeral ||
      parentThreadId || source?.subAgent || String(source).startsWith('subAgent')) {
    return false;
  }
  const dir = fs.realpathSync(cwd);
  return ctx.contains(ctx.workspace, dir) && workspaceKey(ctx.workspaceFor(dir)) === ctx.workspace;
}

// A batch belongs to one caller in one workspace. It never owns the caller’s checkpoint.
function batchIndex(ctx, id) {
  return workspaceIndex(ctx.workspace, dir => {
    const key = ctx.hash(dir + '\0' + id);
    return ctx.checkPath(path.join(ctx.hub, '.scratch', 'session-progress-batches', key + '.json'));
  });
}

export function batchFile(ctx, id) {
  return batchIndex(ctx, id).file;
}

function prepareFolder(file) {
  const folder = path.dirname(file);
  fs.mkdirSync(folder, { recursive: true });
  const ignore = path.join(folder, '.gitignore');
  if (!fs.existsSync(ignore)) {
    fs.writeFileSync(ignore, '*\n', { flag: 'a' });
  }
}

// Freeze the ordering once. Only keys from pages actually shown can be selected.
function snapshot(ctx, opening, { entries, ...stats }) {
  const rows = entries.map(({ thread, ...row }) => ({ id:thread.id, ...row }));
  if (ctx.antigravity) {
    stats.localOnly = !ctx.syncTitles;
  }
  return { opening, scope:ctx.scope, syncTitles:ctx.syncTitles, stats, rows, shown:0, keys:[] };
}

function page(plan, offset) {
  const shown = plan.shown ?? plan.keys.length;
  check(offset <= shown, '请按 nextOffset 顺序翻完预览。');
  const rows = plan.rows.slice(offset, offset + pageSize).map(({ id, ...row }) =>
    ({ action:'create', hasProgress:false, ...row }));
  const end = offset + rows.length;
  if (end > shown) {
    for (const row of plan.rows.slice(shown, end)) {
      if (row.key) {
        plan.keys.push(row.key);
      }
    }
    plan.shown = end;
  }
  return { ...plan.stats, scope:plan.scope, rows, nextOffset: end < plan.rows.length ? end : null };
}

function confirmSelection(plan, keys, syncTitles) {
  if (plan.rows) {
    check(plan.rows.length === (plan.shown ?? plan.keys.length), '请先翻完全部预览。');
  } else {
    // Old previews recorded only the keys shown so far, not the full inventory.
    check(!keys.includes('all'), '旧版预览请逐项 --confirm KEY，或在新会话中重新预览。');
  }
  const selected = new Set(keys.length === 1 && keys[0] === 'all' ? plan.keys : keys);
  const ordered = plan.keys.filter(key => selected.has(key));
  check(ordered.length && ordered.length === selected.size, '只能确认本次预览中的候选。');
  if (plan.selected) {
    check(JSON.stringify(plan.selected) === JSON.stringify(ordered) && plan.syncTitles === syncTitles,
      '批次已确认，不能更改范围或改名方式。');
    return;
  }
  plan.selected = ordered;
  plan.syncTitles = syncTitles;
  plan.results = {};
}

function batchStatus(plan, offset = 0) {
  const selected = plan.selected ?? plan.keys;
  const status = {
    phase: plan.selected ? 'confirmed' : 'preview', scope:plan.scope,
    syncTitles: Boolean(plan.syncTitles), total: selected.length, saved: 0, skipped: 0, failed: 0,
    remaining: 0, titlePending: 0, archivePending: 0, next: [], rows: [],
  };
  const labels = new Map(plan.rows?.map(row => [row.key, row.title]));
  for (const [i, key] of selected.entries()) {
    const result = plan.results?.[key] ?? { status: plan.selected ? 'waiting' : 'preview' };
    if (result.task) {
      status.saved++;
      if (result.status === 'title-pending') {
        status.titlePending++;
      } else if (result.status === 'archive-pending') {
        status.archivePending++;
      }
    } else if (result.status === 'skipped') {
      status.skipped++;
    } else if (result.status === 'failed') {
      status.failed++;
    } else if (plan.selected) {
      status.remaining++;
      if (status.next.length < batchSize) {
        status.next.push({ key, cursor: result.cursor });
      }
    }
    if (i >= offset && i < offset + pageSize) {
      status.rows.push({ key, title:labels.get(key), hasProgress:Boolean(result.task), ...result });
    }
  }
  if (status.archivePending) {
    status.next = [];
  }
  status.nextOffset = offset + pageSize < selected.length ? offset + pageSize : null;
  return status;
}

// A lost reverse pointer must not create a duplicate of a session with a recorded thread ID.
export function indexedThreads(ctx) {
  const ids = new Map();
  if (fs.existsSync(ctx.sessions)) {
    for (const name of fs.readdirSync(ctx.sessions)) {
      if (/^\d+(?:-\d+)?\.json$/.test(name)) {
        const file = ctx.checkPath(path.join(ctx.sessions, name));
        const info = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (workspaceKey(info.workspace) === ctx.workspace && info.threadId) {
          const valid = name === info.id + '.json' && !ids.has(info.threadId);
          ids.set(info.threadId, valid ? String(info.id) : null);
        }
      }
    }
  }
  return ids;
}

async function isIdle(ctx, client, thread) {
  if (thread.id === ctx.hostKey) {
    return false;
  }
  if (thread.status === 'idle') {
    return true;
  }
  if (thread.status !== 'notLoaded') {
    return false;
  }
  // A separate app-server can report a live turn as interrupted without an end time.
  const turn = await client.latestTurn(thread.id);
  return turn?.completedAt != null && ['completed', 'failed', 'interrupted'].includes(turn.status);
}

function previewKey(ctx, thread, legacy = false) {
  const identity = [ctx.batch.workspace, thread.id, thread.updatedAt, thread.archived];
  if (ctx.antigravity || !legacy) {
    // A manual rename need not change the transcript timestamp.
    identity.push(thread.cwd, thread.name);
  }
  return ctx.hash(JSON.stringify(identity));
}

// A title or a number in it is never proof of a binding. Inspect metadata only.
function progressState(ctx, recorded, id) {
  const binding = ctx.boundSession(id);
  if (!recorded.has(id) && binding === null) {
    return { hasProgress:false };
  }
  if (binding && recorded.get(id) === binding) {
    try {
      const task = ctx.locateTask(binding);
      if (task.info.threadId === id && fs.statSync(task.fileName, {throwIfNoEntry:false})?.isFile()) {
        return { hasProgress:true, task:task.info.task, session:task.info.id };
      }
    } catch {
      // Incomplete or inconsistent local records must block duplicate enrollment.
    }
  }
  return { hasProgress:null };
}

function inArchiveScope(scope, archived) {
  return typeof archived === 'boolean' && (scope === 'legacy' || archived === (scope === 'archived'));
}

async function inventory(ctx, client, recorded, {requested, listing = false} = {}) {
  const entries = [];
  const seen = new Set();
  const counts = {};
  let sessions = 0;
  let archived = 0;
  let unavailable = 0;
  for await (const thread of client.threads()) {
    if (!thread.id || (!listing && thread.id === ctx.hostKey) || seen.has(thread.id)) {
      continue;
    }
    seen.add(thread.id);
    try {
      if (!inScope(ctx, thread)) {
        continue;
      }
      if (!listing && !recorded.has(thread.id) && fs.existsSync(batchFile(ctx, thread.id))) {
        continue;
      }
      sessions++;
      if (thread.archived) {
        archived++;
      }
      if (!inArchiveScope(ctx.scope, thread.archived)) {
        if (typeof thread.archived !== 'boolean') {
          counts.unknown = (counts.unknown || 0) + 1;
        }
        continue;
      }
      if (requested) {
        const key = previewKey(ctx, thread, !ctx.plan.rows);
        if (requested.has(key) && !recorded.has(thread.id) && !ctx.boundSession(thread.id) &&
            await isIdle(ctx, client, thread)) {
          entries.push({ thread, key });
        }
        continue;
      }
      const progress = progressState(ctx, recorded, thread.id);
      const title = redact(thread.name || '').trim() || null;
      const row = { thread, title, archived:thread.archived, ...progress };
      if (listing) {
        entries.push(row);
        continue;
      }
      if (progress.hasProgress !== false) {
        row.action = 'kept';
      } else if (!await isIdle(ctx, client, thread)) {
        row.action = 'busy';
      } else {
        row.action = 'create';
        row.key = previewKey(ctx, thread);
      }
      counts[row.action] = (counts[row.action] || 0) + 1;
      entries.push(row);
    } catch {
      unavailable++;
    }
  }
  entries.sort((a, b) => (a.thread.createdAt || 0) - (b.thread.createdAt || 0) ||
    a.thread.id.localeCompare(b.thread.id));
  const unarchived = sessions - archived - (counts.unknown || 0);
  return { entries, sessions, unarchived, archived, counts, unavailable };
}

export async function listSessions(ctx, args) {
  check(ctx.hostKey, '缺少当前客户端身份，只能用 list 或 list --archive 查看本地进度。');
  const {values, positionals} = parseArgs({args,allowPositionals:true,options:{
    archive:{type:'boolean'},offset:{type:'string'},
  }});
  const offset = Number(values.offset ?? 0);
  check(Number.isSafeInteger(offset) && offset >= 0 && positionals.length <= 1,
    '用法 list --sessions [--archive] [--offset N] [关键词]');
  ctx.scope = values.archive ? 'archived' : 'unarchived';
  const keyword = positionals[0]?.toLowerCase();
  const client = ctx.antigravity ?? await (await import('./codex.mjs')).connectCodex();
  try {
    const { entries, counts, unavailable } = await inventory(ctx, client, indexedThreads(ctx), {listing:true});
    const matches = keyword ? entries.filter(row=>row.title?.toLowerCase().includes(keyword)) : entries;
    const rows = matches.slice(offset, offset + pageSize).map(({thread,...row}) => row);
    console.log(JSON.stringify({ scope:ctx.scope, total:matches.length, rows, unknown:counts.unknown || 0,
      unavailable, nextOffset:offset+rows.length < matches.length ? offset+rows.length : null }));
  } finally {
    client.close();
  }
}

// Direct reads keep a batch of five independent of the size of the client index.
// Older previews and Codex clients without archive evidence still need the list.
async function candidates(ctx, client, recorded, plan, requested) {
  const unresolved = new Set();
  if (!plan.rows) {
    const scan = await inventory(ctx, client, recorded, {requested});
    return new Map(scan.entries.map(entry => [entry.key, entry]));
  }
  const byKey = new Map();
  for (const row of plan.rows) {
    if (!requested.has(row.key) || recorded.has(row.id)) {
      continue;
    }
    try {
      const thread = await client.read(row.id);
      if (thread.id !== row.id) {
        continue;
      }
      if (thread.archived === undefined && !ctx.antigravity) {
        thread.archived = rolloutArchived(thread);
      }
      if (thread.archived === undefined) {
        unresolved.add(row.key);
      } else if (inArchiveScope(ctx.scope, thread.archived) && previewKey(ctx, thread) === row.key && !ctx.boundSession(thread.id) &&
          inScope(ctx, thread) && await isIdle(ctx, client, thread)) {
        byKey.set(row.key, { thread, key: row.key });
      }
    } catch {
      // Unavailable or moved conversations are skipped individually.
    }
  }
  if (unresolved.size) {
    for (const entry of (await inventory(ctx, client, recorded, {requested:unresolved})).entries) {
      byKey.set(entry.key, entry);
    }
  }
  return byKey;
}

async function verify(ctx, client, member, archived = member.archived) {
  check(!fs.existsSync(batchFile(ctx, member.id)), '整理请求所在会话已排除。');
  const latest = await client.read(member.id);
  if (!ctx.antigravity && latest.archived === undefined) {
    latest.archived = rolloutArchived(latest);
    if (latest.archived === undefined) {
      for await (const row of client.threads()) {
        if (row.id === member.id) {
          latest.archived = row.archived;
          break;
        }
      }
    }
  }
  check(latest.archived === archived && (!ctx.antigravity || latest.updatedAt === member.updatedAt),
    '会话内容或归档状态已变化，请重新预览。');
  check(latest.id === member.id && latest.cwd === member.cwd && inScope(ctx, latest) &&
    (latest.name ?? '') === (member.name ?? ''), '会话已变化，请重新预览。');
  check(await isIdle(ctx, client, latest), '会话尚未空闲，已跳过。');
}

async function prepare(ctx, client, { thread, key }, cursor, options = {}) {
  check(ctx.boundSession(thread.id) === null, '当前会话已编号，已跳过。');
  await verify(ctx, client, thread);
  const scope = ctx.hash(JSON.stringify([key, thread.name]));
  const result = await reviewHistory(client, thread.id, scope, null, {
    batch: true, detail: options.detail, part: options.part,
    smallPage: options['small-page'] || options.read?.length > 1,
    next: cursor && cursor !== key ? cursor.slice(key.length + 1) : undefined,
    through: options.ticket?.slice(key.length + 1),
  });
  await verify(ctx, client, thread);
  check(ctx.boundSession(thread.id) === null, '会话已在其他窗口建档，已跳过。');
  const title = redact(titleBody(thread.name)) || null;
  if (options.ticket) {
    check(result.position, '缺少完整的历史保存凭据。');
    return { title, position: result.position };
  }
  return { action: 'create', title, excerpt: result.excerpt,
    ticket: result.through ? key + '.' + result.through : undefined,
    next: result.next ? key + ':' + result.next : null };
}

async function syncTitle(ctx, client, member, title, allowRestore) {
  await verify(ctx, client, member);
  try {
    await client.rename(member.id, title);
  } catch (error) {
    // Some Codex versions cannot set the name of a stored archived rollout.
    if (!member.archived || !allowRestore || !/no rollout found|archived/i.test(error.message)) {
      throw error;
    }
    try {
      await client.unarchive(member.id);
    } catch {
      throw new Error('无法确认临时取消归档的结果，暂停本批。', { cause: 'archive-pending' });
    }
    try {
      await verify(ctx, client, member, false);
      await client.rename(member.id, title);
    } finally {
      try {
        await client.archive(member.id);
        let archived = false;
        for await (const thread of client.threads()) {
          if (thread.id === member.id) {
            archived = thread.archived;
            break;
          }
        }
        check(archived, '归档未恢复。');
      } catch {
        throw new Error('无法确认原归档状态，暂停本批。', { cause: 'archive-pending' });
      }
    }
  }
  check((await client.read(member.id)).name === title, '改名回读不符。');
}

async function syncCapturedTitle(ctx, { key, thread }, task) {
  const id = task.info.id;
  const result = { task: id, sessions: [id] };
  try {
    const client = ctx.antigravity;
    const title = await client.syncBatchTitle(ctx, task, thread, () => {
      // If an earlier write succeeded without readback, only verification is allowed.
      check(previewKey(ctx, thread) === key, '原会话已变化，请核对。');
      return verify(ctx, client, thread);
    });
    return { ...result, status: 'saved', failed: [], title };
  } catch (error) {
    return { ...result, status: 'title-pending', failed: [id], error: error.message };
  }
}

// Only the controller that saved this exact checkpoint may retry its missing title.
function retryTitle(ctx, plan, key) {
  const pending = plan.pending?.[key];
  check(plan.keys.includes(key) && pending, '该项没有待重试的标题。');
  return ctx.locked(async () => {
    const task = ctx.lookup(pending.id);
    const { info } = task;
    check(!info.numbered && !info.sessionTitle && task.rev === pending.rev &&
      ctx.boundSession(info.threadId) === String(info.id), '进度、绑定或标题已变化，请核对。');
    const thread = ctx.antigravity.read(info.threadId);
    const alreadyNamed = thread.name === '[' + info.id + '] ' + info.title;
    check(alreadyNamed || previewKey(ctx, thread) === key, '原会话已变化，请核对。');
    await verify(ctx, ctx.antigravity, thread);
    return syncCapturedTitle(ctx, { key, thread }, task);
  });
}

async function commit(ctx, client, entry, row, allowRestore) {
  const { thread } = entry;
  const prepared = await prepare(ctx, client, entry, null, { ticket: row.ticket });
  const summary = { summary: ctx.normalizeSummary(redact(row.summary ?? '')) };
  if (row.add !== undefined) {
    check(row.add && typeof row.add === 'object' && !Array.isArray(row.add), '关键记录必须按键提供。');
    summary.add = Object.fromEntries(Object.entries(row.add).map(([key, value]) => [key, redact(value)]));
  }
  const keepTitle = ctx.syncTitles && prepared.title && prepared.title.length <= 80;
  const title = keepTitle ? prepared.title : redact(titleBody(row.title || thread.name));
  check(title, '请提供简短标题。');
  return ctx.locked(async () => {
    await verify(ctx, client, thread);
    check(ctx.boundSession(thread.id) === null, '会话已在其他窗口建档，已跳过。');
    const id = ctx.createSession(title, null, summary, thread.id, thread.archived, prepared.position, thread);
    // Record the binding before any client call so an interrupted rename never re-enrolls a chat.
    if (ctx.syncTitles) {
      const task = ctx.lookup(id);
      ctx.plan.pending ??= {};
      ctx.plan.pending[entry.key] = { id, rev: task.rev };
      recordResult(ctx, entry.key, { status: 'title-pending', task: id });
      return syncCapturedTitle(ctx, entry, task);
    }
    if (ctx.antigravity) {
      return { status: 'saved', task: id, sessions: [id], failed: [], localOnly: true };
    }
    const numbered = '[' + id + '] ' + (prepared.title || title);
    if (thread.name !== numbered) {
      const status = thread.archived && allowRestore ? 'archive-pending' : 'title-pending';
      recordResult(ctx, entry.key, { status, task: id });
      try {
        await syncTitle(ctx, client, thread, numbered, allowRestore);
      } catch (error) {
        if (error.cause === 'archive-pending') {
          return { status: 'archive-pending', task: id, session: id, error: error.message };
        }
        return { status: 'title-pending', task: id, sessions: [id], failed: [id] };
      }
    }
    return { status: 'saved', task: id, sessions: [id], failed: [] };
  });
}

// Persist only delivery state. Never store transcript fragments or an uncommitted summary.
function recordResult(ctx, key, data, failed = false) {
  const { plan } = ctx;
  if (data.status === 'saved' && plan.pending?.[key]) {
    delete plan.pending[key];
  }
  if (!plan.results[key]?.task || data.task) {
    let status = data.status ?? (data.next ? 'reading' : 'ready');
    if (failed) {
      status = 'failed';
    }
    plan.results[key] = { status, task: data.task, cursor: data.next || undefined };
  }
  ctx.write(ctx.checkPath(ctx.batch.file), JSON.stringify(plan));
}

async function processBatch(ctx, client, options, recorded) {
  const { plan } = ctx;
  const allowed = new Set(plan.selected);
  const retries = options['retry-title'];
  const requests = options.rows ?? (retries ?? options.read).map(cursor => ({ cursor }));
  const requestKey = row => options.apply ? row.ticket.split('.')[0] : row.cursor.split(':')[0];
  const requested = new Set(requests.map(requestKey).filter(key => allowed.has(key)));
  const byKey = retries ? new Map() : await candidates(ctx, client, recorded, plan, requested);
  const results = [];
  for (const row of requests) {
    const key = requestKey(row);
    if (!allowed.has(key)) {
      results.push({ key, status:'skipped', error:'不在本批可处理范围内。' });
      continue;
    }
    let data;
    let failed = false;
    try {
      if (retries) {
        data = await retryTitle(ctx, plan, key);
      } else {
        const entry = byKey.get(key);
        check(entry, '会话已编号、尚未空闲或预览已过期，已跳过。');
        data = options.apply ? await commit(ctx, client, entry, row, options['sync-archived']) :
          await prepare(ctx, client, entry, row.cursor, options);
      }
    } catch (error) {
      failed = Boolean(options.apply && byKey.has(key));
      data = { status: 'skipped', error: error.message };
    }
    results.push({ key, ...data });
    if (!options.detail) {
      recordResult(ctx, key, data, failed);
    }
    if (data.status === 'archive-pending') {
      break;
    }
  }
  return results;
}

async function runBatch(ctx, client, file, options, previewing, recorded) {
  const offset = Number(options.offset ?? 0);
  const plan = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const identity = scope => ctx.hash(JSON.stringify([ctx.batch.workspace, ctx.hostKey, scope]));
  if (previewing && options.offset === undefined) {
    if (plan?.selected) {
      const status = batchStatus(plan);
      check(!status.remaining && !status.archivePending && !(plan.syncTitles && status.titlePending),
        '已有未完成的批次，请用 --status 核对后继续。');
    }
    ctx.scope = options.archive ? 'archived' : 'unarchived';
    const preview = snapshot(ctx, identity(ctx.scope), await inventory(ctx, client, recorded));
    const data = page(preview, 0);
    ctx.write(file, JSON.stringify(preview));
    return data;
  }
  check(plan, '当前会话没有预览，请先选择范围。');
  if (!plan.scope) {
    // Older batches bound the first turn into their identity. Verify it only when resuming those files.
    const {turnId} = await client.opening(ctx.hostKey);
    const original = ctx.hash(ctx.hostKey + '\0' + turnId + (plan.includeArchived ? ':archive' : ''));
    check(turnId && plan.opening === original, '当前会话与原预览不一致。');
    plan.scope = ctx.antigravity && !plan.includeArchived ? 'unarchived' : 'legacy';
    plan.opening = identity(plan.scope);
    delete plan.includeArchived;
    if (plan.stats) {
      plan.stats.unarchived = plan.stats.sessions - plan.stats.archived - (plan.stats.counts.unknown || 0);
      delete plan.stats.active;
    }
  }
  check(plan.opening === identity(plan.scope), '当前会话与原预览不一致。');
  check((!options.archive || plan.scope === 'archived') && (!options.unarchived || plan.scope === 'unarchived'),
    '请沿用已选择的归档范围。');
  ctx.scope = plan.scope;
  if (previewing) {
    check(plan.rows && !plan.selected && plan.syncTitles === ctx.syncTitles, '请先核对原预览及改名范围。');
    const data = page(plan, offset);
    ctx.write(file, JSON.stringify(plan));
    return data;
  }
  check(!ctx.syncTitles || plan.syncTitles === true, '原预览或确认只包含本地补录，不能追加改名。');
  if (options.confirm) {
    confirmSelection(plan, options.confirm, ctx.syncTitles);
    ctx.write(file, JSON.stringify(plan));
  }
  if (options.status || options.confirm) {
    return batchStatus(plan, offset);
  }
  check(plan.selected?.length, '请先按用户选择执行 --confirm KEY 或 --confirm all，再读取或保存。');
  check(ctx.syncTitles === plan.syncTitles, '请沿用已确认的标题同步选项。');
  check(!Object.values(plan.results).some(row => row.status === 'archive-pending'),
    '本批存在未核实的归档状态，请先用 --status 核对。');
  ctx.plan = plan;
  return processBatch(ctx, client, options, recorded);
}

export async function captureAll(ctx, options) {
  const invalidCaller = '请在当前工作副本中用可核实身份的主会话发起整理。';
  check(ctx.hostKey, invalidCaller);
  ctx.batch = batchIndex(ctx, ctx.hostKey);
  const {file} = ctx.batch;
  const previewing = !options.apply && !options.read && !options['retry-title'] && !options.status && !options.confirm;
  check(previewing || fs.existsSync(file), '当前会话没有已确认范围的预览。');
  ctx.syncTitles = Boolean(options['sync-titles'] || options['retry-title']);
  check(ctx.antigravity || !ctx.syncTitles, '--sync-titles 和 --retry-title 仅用于 Antigravity。');
  check(!ctx.antigravity || (!options['sync-archived'] && !options.detail),
    'Antigravity 不支持临时取消归档或读取工具详情。');
  const client = ctx.antigravity ?? await (await import('./codex.mjs')).connectCodex(20000, Boolean(options.apply || options.read));
  try {
    const caller = await client.read(ctx.hostKey);
    check(caller.id === ctx.hostKey && inScope(ctx, caller) && caller.archived !== true, invalidCaller);
    const recorded = indexedThreads(ctx);
    check(progressState(ctx, recorded, ctx.hostKey).hasProgress !== null, '发起会话的绑定索引不完整，请先核对。');
    if (previewing) {
      prepareFolder(file);
    }
    const run = () => runBatch(ctx, client, file, options, previewing, recorded);
    const result = options.status ? await run() : await withFileLock(ctx.checkPath(file + '.lock'), run);
    console.log(JSON.stringify(result));
  } finally {
    client.close();
  }
}
