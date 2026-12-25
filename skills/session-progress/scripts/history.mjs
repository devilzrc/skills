// Public history is input for review. Only an acknowledged position goes into the session index.
import { createHash } from 'node:crypto';

const smallPageSize = 8000;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const tools = new Set(['commandExecution', 'mcpToolCall', 'dynamicToolCall', 'functionCallOutput', 'webSearch', 'fileChange']);

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

export function explicitReadOnlyRequest(text) {
  return /^show progress for \d+(?:-\d+)?[.?!]?$/i.test(text) ||
    /^(?:do not|don't) keep a record\b/i.test(text);
}

export function redact(text) {
  return text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, '[redacted]')
    .replace(/\b(?:sk-[\w-]{16,}|gh[pousr]_[\w-]{12,}|github_pat[_][\w-]{12,})\b/g, '[redacted]')
    .replace(/(\b(?:(?:proxy-)?authorization|(?:set-)?cookie)["']?[ \t]*[:=][ \t]*)[^\r\n]+/gi, '$1[redacted]')
    .replace(/\bBearer\s+[^\s"',}]+/gi, 'Bearer [redacted]')
    .replace(/((?:password|api[_-]?key|(?:access[_-]?|refresh[_-]?)?token|secret|密码|密钥)["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,}]+)/gi, '$1[redacted]')
    .replace(/(--(?:password|api[_-]?key|access[_-]?token|token|secret)\s+)(?:"[^"\n]*"|'[^'\n]*'|\S+)/gi, '$1[redacted]');
}

function textParts(parts) {
  return (parts ?? []).filter(p => ['inputText', 'input_text', 'text'].includes(p?.type) &&
    typeof p.text === 'string').map(p => p.text).join('\n');
}

function publicRow(threadId, turnId, item) {
  if (item.type === 'userMessage') {
    const text = textParts(item.content);
    if (text.trim()) {
      return ['user', text];
    }
    return ['user', '[non-text input]'];
  }
  if (item.type === 'agentMessage' && item.text?.trim()) {
    if (item.phase === 'commentary') {
      return ['commentary', item.text];
    }
    if (item.phase === 'partial_answer' || item.phase === 'partialAnswer') {
      return ['partial', item.text];
    }
    if (item.phase == null || item.phase === 'final_answer' || item.phase === 'finalAnswer') {
      return ['assistant', item.text];
    }
  }
  if (item.type === 'plan' && item.text?.trim()) {
    return ['plan', item.text];
  }
  if (tools.has(item.type)) {
    const ref = hash([threadId, turnId, item.id]).slice(0, 16);
    const name = item.tool || item.name;
    const row = ['tool', ref, name ? item.type + '/' + name : item.type];
    if (item.status) {
      row.push(item.status);
    }
    if (item.exitCode != null) {
      row.push(item.exitCode);
    }
    return row;
  }
  return null;
}

function formatDetail(item, part) {
  let value;
  if (part === 'input') {
    if (item.type === 'commandExecution') {
      value = item.command;
    } else if (item.type === 'webSearch') {
      value = item.action ?? item.query;
    } else if (item.type === 'fileChange') {
      value = item.changes.map(({ path, kind }) => ({ path, kind }));
    } else {
      value = item.arguments;
    }
  } else if (part === 'diff' && item.type === 'fileChange') {
    value = item.changes.map(({ path, kind, diff }) => ({ path, kind, diff }));
  } else if (part === 'output') {
    switch (item.type) {
      case 'commandExecution': value = item.aggregatedOutput; break;
      case 'mcpToolCall': value = item.error ?? item.result?.structuredContent ?? textParts(item.result?.content); break;
      case 'dynamicToolCall': value = textParts(item.contentItems); break;
      case 'functionCallOutput': value = typeof item.output === 'string' ? item.output : textParts(item.output); break;
      case 'webSearch': value = item.results; break;
    }
  }
  check(value != null && value !== '', '该条记录没有可读取的指定详情。');
  if (typeof value === 'string') {
    return redact(value);
  }
  return JSON.stringify(value, (key, entry) => {
    if (/^(?:password|api[_-]?key|(?:proxy-)?authorization|(?:set-)?cookie|(?:access[_-]?|refresh[_-]?)?token|secret|密码|密钥)$/i.test(key)) {
      return '[redacted]';
    }
    if (/^(?:_meta|imageUrl|audioUrl|base64|reasoning|encrypted_content)$/i.test(key)) {
      return undefined;
    }
    return typeof entry === 'string' ? redact(entry) : entry;
  });
}

// The digest covers all reviewed rows, including the item identities and message order.
// A live thread may grow while the agent reads pages. Bound that read to its original prefix.
export async function reviewHistory(client, threadId, key, after, options) {
  const { next, through, detail, part, batch } = options;
  // One scan can return four chunks. Cursors use an absolute offset, independent of the output limit.
  const pageSize = detail || options.smallPage ? smallPageSize : 4 * smallPageSize;
  const token = next ?? through;
  const mode = options.fromStart ? 'f' : 'i';
  const match = token && /^([if])(\d+)\.(?:(\d+)\.)?([a-f0-9]{24})$/.exec(token);
  check(!token || (match && match[1] === mode && Boolean(next) === Boolean(match[3])), '历史分页或保存凭据无效。');
  const count = match ? Number(match[2]) : 0;
  const offset = next ? Number(match[3]) : 0;
  const start = options.fromStart ? null : after;
  const digest = createHash('sha256').update(JSON.stringify([key, threadId, after, mode, detail, part]));
  let anchor = start;
  let last;
  let coveredTurn;
  let length = 0;
  let rows = 0;
  let excerpt = '';
  let pending = false;
  const seen = new Set();
  for await (const entry of client.items(threadId, start)) {
    const { turnId, item } = entry;
    const row = publicRow(threadId, turnId, item);
    const id = JSON.stringify([turnId, item.id]);
    if (anchor) {
      check(turnId === anchor.turnId && item.id === anchor.itemId && (entry.historyHash ?? hash(row)) === anchor.hash,
        '已保存的历史位置发生变化，请核对后用 --from-start 重新读取。');
      seen.add(id);
      anchor = null;
      continue;
    }
    if (!row) {
      continue;
    }
    check(turnId && item.id && !seen.has(id), '历史记录缺少编号或重复，请重新读取。');
    seen.add(id);
    if (item.status === 'inProgress' || item.status === 'in_progress') {
      pending = true;
      break;
    }
    if (detail) {
      if (row[0] !== 'tool' || row[1] !== detail) {
        continue;
      }
      const full = entry.outputDeferred && part === 'output'
        ? await client.readItem(threadId, turnId, item.id) : entry;
      check(full.item.id === item.id && full.item.type === item.type && full.turnId === turnId,
        '详情与工具记录不一致。');
      const text = formatDetail(full.item, part);
      digest.update(text);
      length = text.length;
      excerpt = text.slice(offset, offset + pageSize);
      break;
    }
    last = { turnId, itemId: item.id, hash: entry.historyHash ?? hash(row) };
    if (turnId === options.pendingTurn) {
      coveredTurn = turnId;
    }
    digest.update(JSON.stringify(last));
    rows++;
    // Hash the whole window, but stop formatting once a following character is known to exist.
    if (!through && length <= offset + pageSize) {
      const line = JSON.stringify(row.map(v => typeof v === 'string' ? redact(v) : v)) + '\n';
      if (length + line.length > offset && excerpt.length < pageSize) {
        const from = Math.max(0, offset - length);
        excerpt += line.slice(from, from + pageSize - excerpt.length);
      }
      length += line.length;
    }
    if (!batch && count && rows === count) {
      break;
    }
  }
  check(!anchor, '无法核实已保存的历史位置。');
  check(!detail || length > 0, '找不到此工具记录，请核对当前会话及未处理范围。');
  check(!batch || (!pending && (detail || rows)), '会话仍在执行或没有可读记录。');
  const version = digest.digest('hex');
  const signature = pos => hash([version, rows, pos]);
  check(!token || (rows === count && match[4] === signature(offset)), '会话历史已变化，请从第一页重新读取。');
  if (through) {
    check(last, '没有可确认的记录。');
    return { position: last, coveredTurn };
  }
  check(!offset || offset < length, '历史分页位置无效。');
  excerpt = excerpt.replace(/[\uD800-\uDBFF]$/, '');
  const end = offset + excerpt.length;
  const more = end < length;
  return {
    rows, excerpt, pending,
    next: more ? mode + rows + '.' + end + '.' + signature(end) : null,
    through: !more && last ? mode + rows + '.' + signature(0) : undefined,
  };
}
