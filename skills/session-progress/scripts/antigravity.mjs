import * as fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { userRoot } from './workspace.mjs';

const profiles = { app: 'antigravity', cli: 'antigravity-cli', ide: 'antigravity-ide' };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const require = createRequire(import.meta.url);

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

function localFile(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (info) {
    check(info.isFile() && path.relative(file, fs.realpathSync(file)) === '', 'Antigravity 文件路径异常。');
  }
  return info;
}

// Read a consistent snapshot, without creating a database, WAL or shared memory.
function snapshot(root, id, titles) {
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
    const query = `SELECT s.conversation_id AS id, s.workspace_uris, s.status, s.not_fully_idle,
        s.killed, s.step_count, s.last_modified_time, ${titles ? 's.title,' : ''} f.archived
      FROM conversation_summaries s
      LEFT JOIN (
        SELECT conversation_id, CASE WHEN COUNT(*)=1 THEN MAX(archived) END AS archived
        FROM conversations_fts WHERE chunk_index=-1 ${id ? 'AND conversation_id=?' : ''}
        GROUP BY conversation_id
      ) f ON f.conversation_id=s.conversation_id
      WHERE s.nesting_depth=0 AND COALESCE(s.parent_conversation_id,'')=''
        ${id ? 'AND s.conversation_id=?' : ''}`;
    const rows = db.prepare(query).all(...(id ? [id, id] : []));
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

// Only the two public content fields can become history. Never forward arbitrary log objects.
async function* messages(thread) {
  check(localFile(thread.transcript), '会话日志不可用。');
  const input = fs.createReadStream(thread.transcript, { encoding: 'utf8' });
  const lines = createInterface({ input, crlfDelay: Infinity });
  let last = -1;
  try {
    for await (const line of lines) {
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        throw new Error('会话日志不完整，已停止。');
      }
      const index = step.step_index;
      check(Number.isSafeInteger(index) && index > last, '会话步骤顺序异常。');
      check(last !== -1 || index === 0, '会话日志起点缺失，无法确认完整历史。');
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
      yield { turnId: thread.id, item };
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

export function antigravity(key) {
  const [, profile, uuidPart, ...rest] = key.split(':');
  check(key.startsWith('ag:') && Object.hasOwn(profiles, profile) && uuid.test(uuidPart) && !rest.length,
    '请使用当前 Antigravity 主会话提供的 --ag app:UUID、cli:UUID 或 ide:UUID。');
  const root = path.join(userRoot, '.gemini', profiles[profile]);
  function read(id, titles = true) {
    const prefix = 'ag:' + profile + ':';
    const raw = id.slice(prefix.length);
    check(id.startsWith(prefix) && uuid.test(raw), 'Antigravity 来源不一致。');
    const rows = snapshot(root, raw, titles);
    check(rows.length === 1, '未找到可核验的 Antigravity 主会话。');
    return resolveThread(root, profile, rows[0]);
  }
  return {
    localOnly: true, root, read,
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
