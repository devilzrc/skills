import * as fs from 'node:fs';
import path from 'node:path';
import { redact, reviewHistory } from './history.mjs';
import { parseArgs } from 'node:util';

const batchSize = 5;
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
      read: { type: 'string', multiple: true }, apply: { type: 'boolean' }, stdin: { type: 'boolean' },
      'sync-archived': { type: 'boolean' }, 'include-archived': { type: 'boolean' }, detail: { type: 'string' }, part: { type: 'string' },
    } });
    check(!(values.read && values.apply) && Boolean(values.apply) === Boolean(values.stdin),
      '读取用 --read KEY，保存用 --apply --stdin。');
    check(!values['sync-archived'] || values.apply, '临时取消归档改名只在已确认的保存批次中使用。');
    check(!values.read || values.read.length <= batchSize, '每批最多读取 5 项。');
    check(values.offset === undefined || (!values.read && !values.apply && /^\d+$/.test(values.offset)),
      '--offset 只用于预览分页。');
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
  return ctx.contains(ctx.workspace, dir) && ctx.workspaceFor(dir) === ctx.workspace;
}

// Administration chats never get a progress entry, even when scanned from a later batch.
export function batchFile(ctx, id) {
  const key = ctx.hash(ctx.workspace + '\0' + id);
  return ctx.checkPath(path.join(ctx.hub, '.scratch', 'session-progress-batches', key + '.json'));
}

function rememberPreview(ctx, file, opening, rows, offset) {
  const folder = path.dirname(file);
  fs.mkdirSync(folder, { recursive: true });
  const ignore = path.join(folder, '.gitignore');
  if (!fs.existsSync(ignore)) {
    fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
  }
  const previous = offset && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const keys = new Set(previous?.opening === opening ? previous.keys : []);
  for (const row of rows) {
    keys.add(row.key);
  }
  ctx.write(file, JSON.stringify({ opening, keys: [...keys] }));
}

// A lost reverse pointer must not create a duplicate of a session with a recorded thread ID.
export function indexedThreads(ctx) {
  const ids = new Set();
  if (fs.existsSync(ctx.sessions)) {
    for (const name of fs.readdirSync(ctx.sessions)) {
      if (/^\d+(?:-\d+)?\.json$/.test(name)) {
        const file = ctx.checkPath(path.join(ctx.sessions, name));
        const info = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (info.workspace === ctx.workspace && info.threadId) {
          ids.add(info.threadId);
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

async function inventory(ctx, client, recorded, requested) {
  const entries = [];
  const seen = new Set();
  const counts = {};
  let sessions = 0;
  let archived = 0;
  let unavailable = 0;
  for await (const thread of client.threads()) {
    if (!thread.id || thread.id === ctx.hostKey || seen.has(thread.id)) {
      continue;
    }
    seen.add(thread.id);
    try {
      if (!inScope(ctx, thread) || fs.existsSync(batchFile(ctx, thread.id))) {
        continue;
      }
      sessions++;
      if (thread.archived) {
        archived++;
      }
      if (client.localOnly && (thread.archived === null || (thread.archived && !ctx.includeArchived))) {
        const reason = thread.archived === null ? 'unknown' : 'excludedArchived';
        counts[reason] = (counts[reason] || 0) + 1;
        continue;
      }
      if (recorded.has(thread.id) || ctx.boundSession(thread.id) !== null) {
        counts.kept = (counts.kept || 0) + 1;
        continue;
      }
      const key = ctx.hash(JSON.stringify([ctx.workspace, thread.id, thread.updatedAt, thread.archived]));
      if (requested && !requested.has(key)) {
        continue;
      }
      if (!await isIdle(ctx, client, thread)) {
        counts.busy = (counts.busy || 0) + 1;
        continue;
      }
      counts.create = (counts.create || 0) + 1;
      entries.push({ thread, key });
    } catch {
      unavailable++;
    }
  }
  entries.sort((a, b) => (a.thread.createdAt || 0) - (b.thread.createdAt || 0) ||
    a.thread.id.localeCompare(b.thread.id));
  return { entries, sessions, archived, counts, unavailable };
}

function preview({ entries, ...stats }, offset) {
  const rows = entries.slice(offset, offset + 20).map(({ key, thread }) => ({
    key, action: 'create', title: redact(titleBody(thread.name)) || null, archived: thread.archived,
  }));
  return { ...stats, rows, nextOffset: offset + rows.length < entries.length ? offset + rows.length : null };
}

async function verify(ctx, client, member) {
  check(!fs.existsSync(batchFile(ctx, member.id)), '整理请求所在会话已排除。');
  const latest = await client.read(member.id);
  if (client.localOnly) {
    check(latest.archived === member.archived && latest.updatedAt === member.updatedAt,
      '会话内容或归档状态已变化，请重新预览。');
  }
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
      await verify(ctx, client, member);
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

async function commit(ctx, client, entry, row, allowRestore) {
  const { thread } = entry;
  const prepared = await prepare(ctx, client, entry, null, { ticket: row.ticket });
  const summary = { summary: ctx.normalizeSummary(redact(row.summary ?? '')) };
  if (row.add !== undefined) {
    check(row.add && typeof row.add === 'object' && !Array.isArray(row.add), '关键记录必须按键提供。');
    summary.add = Object.fromEntries(Object.entries(row.add).map(([key, value]) => [key, redact(value)]));
  }
  const title = redact(titleBody(row.title || thread.name));
  check(title, '请提供简短标题。');
  return ctx.locked(async () => {
    await verify(ctx, client, thread);
    check(ctx.boundSession(thread.id) === null, '会话已在其他窗口建档，已跳过。');
    const id = ctx.createSession(title, null, summary, thread.id, thread.archived, prepared.position, thread);
    if (client.localOnly) {
      return { status: 'saved', task: id, sessions: [id], failed: [], localOnly: true };
    }
    const numbered = '[' + id + '] ' + (prepared.title || title);
    if (thread.name !== numbered) {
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

export async function captureAll(ctx, options) {
  const onlyNew = '请在新会话的第一条消息中发起“整理所有会话”。已有会话请用“整理当前会话”。';
  check(ctx.hostKey && ctx.boundSession(ctx.hostKey) === null, onlyNew);
  const file = batchFile(ctx, ctx.hostKey);
  const previewing = !options.apply && !options.read;
  check(previewing || fs.existsSync(file), '当前会话没有已确认范围的预览。');
  const client = ctx.antigravity ?? await (await import('./codex.mjs')).connectCodex(20000, !previewing);
  try {
    check(client.localOnly || !options['include-archived'], '--include-archived 仅用于 Antigravity。');
    check(!client.localOnly || (!options['sync-archived'] && !options.detail),
      'Antigravity 不改客户端标题，也不读取工具详情。');
    ctx.includeArchived = options['include-archived'];
    const caller = await client.read(ctx.hostKey);
    check(caller.id === ctx.hostKey && inScope(ctx, caller) && (!client.localOnly || caller.archived !== true), onlyNew);
    const { turnId, fresh } = await client.opening(ctx.hostKey);
    check(turnId && (!previewing || fresh), onlyNew);
    const opening = ctx.hash(ctx.hostKey + '\0' + turnId + (ctx.includeArchived ? ':archive' : ''));
    const recorded = indexedThreads(ctx);
    check(!recorded.has(ctx.hostKey), onlyNew);
    if (previewing) {
      const scan = await inventory(ctx, client, recorded);
      const offset = Number(options.offset || 0);
      const plan = preview(scan, offset);
      if (client.localOnly) {
        plan.active = plan.sessions - plan.archived - (plan.counts.unknown || 0);
        plan.localOnly = true;
      }
      rememberPreview(ctx, file, opening, plan.rows, offset);
      console.log(JSON.stringify(plan));
      return;
    }
    const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
    check(plan.opening === opening, '当前会话与原预览不一致，请在新会话中重新发起。');
    const allowed = new Set(plan.keys);
    const requests = options.rows || options.read.map(cursor => ({ cursor }));
    const requestKey = row => options.apply ? row.ticket.split('.')[0] : row.cursor.split(':')[0];
    const requested = new Set(requests.map(requestKey).filter(key => allowed.has(key)));
    const scan = await inventory(ctx, client, recorded, requested);
    const byKey = new Map(scan.entries.map(entry => [entry.key, entry]));
    const results = [];
    for (const row of requests) {
      const key = requestKey(row);
      try {
        const entry = byKey.get(key);
        check(entry, '会话已编号、尚未空闲或预览已过期，已跳过。');
        const data = options.apply ? await commit(ctx, client, entry, row, options['sync-archived']) :
          await prepare(ctx, client, entry, row.cursor, options);
        results.push({ key, ...data });
        if (data.status === 'archive-pending') {
          break;
        }
      } catch (error) {
        results.push({ key, status: 'skipped', error: error.message });
      }
    }
    console.log(JSON.stringify(results));
  } finally {
    client.close();
  }
}
