import * as fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { userRoot } from './workspace.mjs';
import { explicitReadOnlyRequest } from './history.mjs';

const profiles = { app: 'antigravity', cli: 'antigravity-cli', ide: 'antigravity-ide' };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const require = createRequire(import.meta.url);

// The event paths identify a profile. Files are opened only under the known profile root.
function eventProfile(event, id) {
  let profile;
  for (const [name, value] of [['transcript', event.transcriptPath], ['artifact', event.artifactDirectoryPath]]) {
    if (value == null || value === '') {
      continue;
    }
    if (typeof value !== 'string') {
      return;
    }
    const address = value.replaceAll('\\','/').replace(/\/+$/, '');
    if (name === 'transcript' && /^transcript(?:_full)?\.jsonl$/.test(address)) {
      continue;
    }
    const dir = name === 'transcript'
      ? address.replace(/\/\.system_generated\/logs\/transcript(?:_full)?\.jsonl$/, '')
      : address;
    if (name === 'transcript' && dir === address) {
      return;
    }
    const [folder, brain, uuidPart] = dir.split('/').slice(-3);
    const kind = Object.keys(profiles).find(key => profiles[key] === folder);
    if (!kind || brain !== 'brain' || uuidPart?.toLowerCase() !== id || (profile && profile !== kind)) {
      return;
    }
    profile = kind;
  }
  return profile;
}

// Hook cwd is the agent's working directory and can differ from the process cwd.
export function readAntigravityEvent(mode) {
  try {
    const event = JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/, ''));
    if (process.env.CODEX_THREAD_ID || typeof event?.cwd !== 'string' || !path.isAbsolute(event.cwd)) {
      return;
    }
    const status = mode === 'ag-status';
    const raw = status ? event.conversation_id : event.conversationId;
    const root = status ? event.session_id ?? raw : event.rootConversationId;
    if (typeof raw !== 'string' || typeof root !== 'string' || raw.toLowerCase() !== root.toLowerCase()) {
      return;
    }
    const id = raw.toLowerCase();
    if (!uuid.test(id)) {
      return;
    }
    if (!status && event.hookEventName !== (mode === 'ag-start' ? 'SessionStart' : 'Stop')) {
      return;
    }
    if (mode === 'ag-stop' && (event.executionNum !== 0 || event.continuationActive !== false ||
        event.fullyIdle !== true || event.error || event.terminationReason !== 'NO_TOOL_CALL')) {
      return;
    }
    const profile = status ? 'cli' : eventProfile(event, id);
    const cwd = fs.realpathSync(event.cwd);
    return { cwd, tag:profile && profile + ':' + id, lastUserInput:event.lastUserInput };
  } catch {
    // Missing event fields or a vanished workspace must never interrupt the client.
  }
}

export function startupHint(tag) {
  const prefix = 'Session Progress: read the installed session-progress skill before the first reply. ' +
    'Respect opt-outs, read-only progress commands, explicit commands and resume first. ';
  const steps = tag
    ? 'For this main chat put --ag ' + tag + ' before every progress.mjs subcommand. ' +
      'Check capture current session. For a verified new chat use start --auto before answering, even for questions. ' +
      'The script syncs the current title via ConversationService on enrollment, resume, capture or rename. ' +
      'Show the exact numbered title in the first reply and save the checkpoint. If titlePending, report it and follow the skill to retry only --sync-title. ' +
      'Never auto-enroll older chats, subagents or bulk controllers.'
    : 'No verified Antigravity profile. Do not guess an ID or auto-enroll. Use manual capture or resume only on request.';
  return { injectSteps:[{systemMessage:{systemMessage:prefix + steps}}] };
}

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

// ConversationService is local to the calling agent. Never accept a service address or credentials from a prompt.
async function conversationService(conversationId, archived = false, signal = AbortSignal.timeout(1500)) {
  const { ANTIGRAVITY_LS_ADDRESS, ANTIGRAVITY_CSRF_TOKEN, ANTIGRAVITY_PROJECT_ID } = process.env;
  const address = /^(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/i.exec(ANTIGRAVITY_LS_ADDRESS);
  check(address && Number(address[2]) <= 65535 && ANTIGRAVITY_CSRF_TOKEN?.trim(),
    '当前会话缺少可用的本机 ConversationService。');
  const { request } = await import('node:http');
  // Never follow redirects or echo a response.
  return async function call(method, annotations) {
    let response;
    try {
      response = await new Promise((resolve, reject) => {
        const req = request({
          hostname:address[1] === '[::1]' ? '::1' : '127.0.0.1', port:Number(address[2]),
          path:'/product.v1.ConversationService/' + method, method:'POST', agent:false, signal,
          headers:{'Content-Type':'application/json', 'Connect-Protocol-Version':'1',
            'x-antigravity-csrf-token':ANTIGRAVITY_CSRF_TOKEN},
        },resolve);
        req.on('error', reject);
        req.end(JSON.stringify({ conversationId, annotations }));
      });
    } catch {
      throw new Error('无法连接本机 ConversationService，请检查客户端和沙箱权限。');
    }
    if (response.statusCode !== 200) {
      response.destroy();
      throw new Error('ConversationService HTTP ' + response.statusCode + '。');
    }
    let data;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of response) {
        size += chunk.length;
        check(size <= 1024 * 1024, '响应过大。');
        chunks.push(chunk);
      }
      data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)));
    } catch {
      throw new Error('ConversationService 响应无效或不完整。');
    }
    const meta = data?.metadata;
    check(data?.id === conversationId && meta?.rootConversationId === conversationId &&
      !meta.parentConversationId && (!ANTIGRAVITY_PROJECT_ID || meta.projectId === ANTIGRAVITY_PROJECT_ID),
      '客户端返回的会话、根会话或项目不匹配。');
    const fields = data.annotations ?? {};
    check(typeof fields === 'object' && !Array.isArray(fields) &&
      (fields.title == null || typeof fields.title === 'string'), '客户端标题响应不完整。');
    check(fields.archived === archived || (!archived && fields.archived === undefined), '客户端归档状态不符。');
    return { title:fields.title ?? '', projectId:meta.projectId, state:data.state };
  };
}

export async function syncAntigravityTitle(ctx, task, thread) {
  const { info } = task;
  const conversationId = process.env.ANTIGRAVITY_CONVERSATION_ID?.toLowerCase();
  check(uuid.test(conversationId) && thread.id === info.threadId &&
    thread.id.endsWith(':' + conversationId), '无法核实当前 Antigravity 会话 ID。');
  check(!task.archived && !thread.archived, '不修改归档会话的标题。');
  const call = await conversationService(conversationId);
  const old = await call('GetConversation');
  // Retry after a blocked first capture still preserves the custom title. An explicit rename sets sessionTitle.
  const initial = !info.from && !info.sessionTitle && !info.numbered;
  return syncVerifiedTitle(ctx, task, call, old, initial && old.title ? old.title : info.title);
}

async function syncVerifiedTitle(ctx, task, call, old, title, beforeWrite) {
  const { observedTitle } = await import('./rename.mjs');
  const plan = observedTitle(ctx, task, old.title, title);
  if (plan.pending) {
    const current = await call('GetConversation');
    check(current.title === old.title, '客户端标题已变化，请先核对。');
    if (beforeWrite) {
      await beforeWrite(current);
    }
    await call('UpdateConversation', {title:plan.target});
    const { title:actual } = await call('GetConversation');
    check(actual === plan.target, '客户端标题回读不一致。');
    observedTitle(ctx, task, actual, title);
  }
  return plan.target;
}

function localFile(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (info) {
    check(info.isFile() && path.relative(file, fs.realpathSync(file)) === '', 'Antigravity 文件路径异常。');
  }
  return info;
}

// Read a consistent snapshot, without creating a database, WAL or shared memory.
function snapshot(root, ids, titles) {
  const file = path.join(root, 'conversation_summaries.db');
  check(localFile(file), '找不到 Antigravity 会话索引。');
  const wal = localFile(file + '-wal');
  const shm = localFile(file + '-shm');
  check(!wal || shm, 'Antigravity 索引正在切换，请稍后重试。');
  const url = pathToFileURL(file);
  url.search = wal ? '?mode=ro' : '?mode=ro&immutable=1';
  let sqlite;
  try {
    sqlite = require('node:sqlite');
  } catch {
    throw new Error('Antigravity 会话索引需要带 node:sqlite 的 Node.js 22.13+。');
  }
  let db;
  try {
    db = new sqlite.DatabaseSync(url.href, { readOnly: true });
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN');
    // Only -1 is conversation metadata. Content chunks also carry archived=0.
    const matchIds = ids ? 'IN (' + ids.map(() => '?').join(',') + ')' : '';
    const query = `SELECT s.conversation_id AS id, s.workspace_uris, s.status, s.not_fully_idle,
        s.killed, s.step_count, s.last_modified_time, ${titles ? 's.title,' : ''} f.archived
      FROM conversation_summaries s
      LEFT JOIN (
        SELECT conversation_id, CASE WHEN COUNT(*)=1 THEN MAX(archived) END AS archived
        FROM conversations_fts WHERE chunk_index=-1 ${ids ? 'AND conversation_id ' + matchIds : ''}
        GROUP BY conversation_id
      ) f ON f.conversation_id=s.conversation_id
      WHERE s.nesting_depth=0 AND COALESCE(s.parent_conversation_id,'')=''
        ${ids ? 'AND s.conversation_id ' + matchIds + ' GROUP BY s.conversation_id HAVING COUNT(*)=1' : ''}`;
    const rows = db.prepare(query).all(...(ids ? [...ids, ...ids] : []));
    check(wal || !localFile(file + '-wal'), '索引发生变化。');
    return rows;
  } catch {
    throw new Error('无法只读核实 Antigravity 索引，请检查客户端版本、权限或稍后重试。');
  } finally {
    db?.close();
  }
}

function resolveThread(root, profile, row) {
  check(uuid.test(row.id) && row.killed === 0, '会话标识或状态不明。');
  const paths = JSON.parse(row.workspace_uris);
  check(Array.isArray(paths) && paths.length === 1 && typeof paths[0] === 'string', '无法确认唯一工作区。');
  const dir = paths[0].startsWith('file:') ? fileURLToPath(paths[0]) : paths[0];
  check(path.isAbsolute(dir), '工作区路径无效。');
  const cwd = fs.realpathSync(dir);
  const file = path.join(root, 'conversations', row.id + '.db');
  const stat = localFile(file);
  check(stat, '会话文件缺失。');
  const logs = path.join(root, 'brain', row.id, '.system_generated', 'logs');
  const full = path.join(logs, 'transcript_full.jsonl');
  const transcript = localFile(full) ? full : path.join(logs, 'transcript.jsonl');
  const log = localFile(transcript);
  const idle = row.status === 'CASCADE_RUN_STATUS_IDLE' && row.not_fully_idle === 0;
  return {
    id: 'ag:' + profile + ':' + row.id, cwd, name: row.title || '', transcript,
    status: idle && log?.size ? 'idle' : 'unknown',
    archived: [0, 1].includes(row.archived) ? row.archived === 1 : null,
    createdAt: stat.birthtimeMs,
    updatedAt: JSON.stringify([row.last_modified_time, row.step_count, log?.size, log?.mtimeMs]),
  };
}

// Read only bound IDs from each profile. Missing and ambiguous rows must remain unknown.
export function readBoundThreads(keys, dirs) {
  const threads = new Map();
  for (const [profile, folder] of Object.entries(profiles)) {
    const prefix = 'ag:' + profile + ':';
    const ids = [];
    for (const key of keys) {
      if (key.startsWith(prefix) && uuid.test(key.slice(prefix.length))) {
        ids.push(key.slice(prefix.length));
      }
    }
    if (!ids.length) {
      continue;
    }
    const root = path.join(userRoot, '.gemini', folder);
    dirs.add(root);
    // Each ID is bound twice. Stay within the SQLite parameter limit of older builds.
    for (let offset = 0; offset < ids.length; offset += 400) {
      let rows;
      try {
        rows = snapshot(root, ids.slice(offset, offset + 400), false);
      } catch {
        continue;
      }
      for (const row of rows) {
        if (row.archived == null) {
          continue;
        }
        try {
          const thread = resolveThread(root, profile, row);
          threads.set(thread.id, thread);
        } catch {
          // One inaccessible conversation must not invalidate its peers.
        }
      }
    }
  }
  return threads;
}

// Only the two public content fields can become history. Never forward arbitrary log objects.
async function* messages(thread, start = 0) {
  check(localFile(thread.transcript), '会话日志不可用。');
  const input = fs.createReadStream(thread.transcript, { encoding: 'utf8', start });
  const lines = createInterface({ input, crlfDelay: Infinity });
  let last = -1;
  let partial = start > 0;
  try {
    for await (const line of lines) {
      if (partial) {
        partial = false;
        continue;
      }
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        throw new Error('会话日志不完整，已停止。');
      }
      const index = step.step_index;
      check(Number.isSafeInteger(index) && index > last, '会话步骤顺序异常。');
      check(start > 0 || last !== -1 || index === 0, '会话日志起点缺失，无法确认完整历史。');
      last = index;
      const user = step.type === 'USER_INPUT' && step.source === 'USER_EXPLICIT';
      const answer = step.type === 'PLANNER_RESPONSE' && step.source === 'MODEL';
      if (!user && !answer) {
        continue;
      }
      check(!step.truncated_fields?.includes('content'), '会话正文已截断，未确认保存位置。');
      const text = typeof step.content === 'string' ? step.content : '';
      if (answer && !text.trim()) {
        continue;
      }
      const id = String(index);
      const item = user
        ? { id, type: 'userMessage', content: [{ type:'inputText', text }] }
        : { id, type: 'agentMessage', text, phase: step.tool_calls?.length ? 'commentary' : 'final_answer' };
      if (!['DONE','CANCELED'].includes(step.status)) {
        item.status = 'inProgress';
      }
      yield { turnId:thread.id, item, createdAt:step.created_at, status:step.status };
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

async function latestRequest(thread, start) {
  let latest;
  for await (const step of messages(thread, start)) {
    if (step.item.type === 'userMessage') {
      latest = step;
    }
  }
  return latest;
}

// A tail can suppress a redundant Stop check. Only a complete scan can trigger a reminder.
export async function lastRequestTime(thread, lastUserInput, savedAt) {
  const tailSize = 64 * 1024;
  if (savedAt) {
    const size = localFile(thread.transcript)?.size;
    if (size > tailSize) {
      const recent = await latestRequest(thread, size - tailSize);
      if (recent && Date.parse(recent.createdAt) <= savedAt) {
        return;
      }
    }
  }
  const latest = await latestRequest(thread, 0);
  if (latest?.status !== 'DONE' || typeof latest.createdAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(latest.createdAt)) {
    return;
  }
  const request = latest.item.content[0].text.trim();
  const viewing = /[/$]sp-(?:view|list|capture-all|renumber)\b|只读|仅查看|查看进度|列出任务|整理所有会话|read[- ]only|capture all sessions/i;
  const optOut = /(?:不|不要|勿|禁止)(?:留档|记录|保存|写入)|no[- ]record|(?:do not|don't) (?:record|save|write)/i;
  if (!request || explicitReadOnlyRequest(request) || viewing.test(request) || optOut.test(request) ||
      (lastUserInput != null && (typeof lastUserInput !== 'string' || lastUserInput.trim() !== request))) {
    return;
  }
  const time = Date.parse(latest.createdAt);
  if (time > 0 && time <= Date.now()) {
    return time;
  }
}

export function antigravity(key) {
  const [, profile, uuidPart, ...rest] = key.split(':');
  check(key.startsWith('ag:') && Object.hasOwn(profiles, profile) && uuid.test(uuidPart) && !rest.length,
    '请使用当前 Antigravity 主会话提供的 --ag app:UUID、cli:UUID 或 ide:UUID。');
  const root = path.join(userRoot, '.gemini', profiles[profile]);
  const prefix = 'ag:' + profile + ':';
  function read(id, titles = true) {
    const raw = id.slice(prefix.length);
    check(id.startsWith(prefix) && uuid.test(raw), 'Antigravity 来源不一致。');
    const rows = snapshot(root, [raw], titles);
    check(rows.length === 1, '未找到可核验的 Antigravity 主会话。');
    return resolveThread(root, profile, rows[0]);
  }
  return {
    root, read,
    async syncBatchTitle(ctx, task, thread, verify) {
      check(process.env.ANTIGRAVITY_CONVERSATION_ID?.toLowerCase() === uuidPart,
        '无法核实发起批量整理的 Antigravity 会话。');
      const target = thread.id.slice(prefix.length);
      check(thread.id.startsWith(prefix) && uuid.test(target) && target !== uuidPart &&
        task.info.threadId === thread.id && task.archived === thread.archived,
        '批量改名目标与已保存的会话不一致。');
      // Bound both lookups and the update together while the progress index is locked.
      const signal = AbortSignal.timeout(1500);
      const caller = await conversationService(uuidPart, false, signal);
      const { projectId } = await caller('GetConversation');
      check(typeof projectId === 'string' && projectId, '无法核实发起会话所属项目。');
      const service = await conversationService(target, thread.archived, signal);
      const call = async (method, annotations) => {
        const chat = await service(method, annotations);
        check(chat.projectId === projectId && chat.state?.runState === 'RUN_STATE_IDLE',
          '客户端会话不属于当前项目或尚未空闲。');
        return chat;
      };
      const old = await call('GetConversation');
      return syncVerifiedTitle(ctx, task, call, old, task.info.title, async current => {
        const matches = old.title ? old.title === thread.name : !thread.name || old.state.summary === thread.name;
        check(matches, '客户端标题与预览不一致。');
        check(current.state.updateTime === old.state.updateTime && current.state.summary === old.state.summary,
          '客户端会话已变化。');
        await verify();
      });
    },
    *threads() {
      for (const row of snapshot(root, null, true)) {
        try {
          yield resolveThread(root, profile, row);
        } catch {
          // Unmatched indexes, secondary workspaces and inaccessible paths are never candidates.
        }
      }
    },
    async opening(id) {
      let turnId;
      for await (const {item} of messages(read(id, false))) {
        if (item.type === 'userMessage') {
          if (turnId) {
            return { turnId, fresh:false };
          }
          check(item.id === '0', '无法核实首条用户请求。');
          turnId = item.id;
        }
      }
      return { turnId, fresh: Boolean(turnId) };
    },
    async *items(id, start) {
      const thread = read(id, false);
      // The log can gain earlier messages without changing the last acknowledged step.
      const prefix = createHash('sha256');
      for await (const row of messages(thread)) {
        prefix.update(JSON.stringify(row.item)).update('\n');
        if (!start || Number(row.item.id) >= Number(start.itemId)) {
          row.historyHash = prefix.copy().digest('hex').slice(0, 24);
          yield row;
        }
      }
    },
    close() {},
  };
}
