// The live Markdown file is the only source of current facts. History is read on demand.
const start = '<!-- session-progress:records -->';
const boundary = '<!-- session-progress:current -->';
const keyFormat = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,79}$/u;
const tick = '`';

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

export function cleanText(value) {
  check(typeof value === 'string', '请提供 UTF-8 文本。');
  const text = value.trim().replace(/\r\n?/g, '\n');
  check(text && !text.includes('\uFFFD') && !text.includes('\0'), '请提供有效的 UTF-8 进度正文。');
  check(!text.includes(start) && !text.includes(boundary), '进度正文包含保留的记录标记。');
  return text;
}

export function bodyOf(text) {
  const match = text.replace(/\r\n?/g, '\n').match(/^# [^\n]+\n\n任务 \d+ · 上次保存于会话 \d+(?:-\d+)? · [^\n]+\n\n([\s\S]+)$/);
  check(match, '找不到已保存的摘要，请核对原文。');
  return match[1].replace(/\n$/, '');
}

function readRecords(body) {
  const facts = new Map();
  if (!body) {
    return facts;
  }
  if (!body.includes(start) && !body.includes(boundary)) {
    // Unstructured checkpoints from older versions must be reconciled explicitly.
    facts.set('legacy', body);
    return facts;
  }
  const parts = body.split(boundary);
  check(parts.length === 2 && body.startsWith(start + '\n') && body.split(start).length === 2,
    '关键记录区不完整，保留原文。');
  const block = parts[0].slice(start.length).trim();
  if (!block) {
    return facts;
  }
  const [heading, ...lines] = block.split('\n');
  check(/^## (关键记录|Key facts)$/.test(heading), '无法识别关键记录区。');
  let key;
  for (const line of lines) {
    if (!key && !line) {
      continue;
    }
    if (key && line.startsWith('  ')) {
      facts.set(key, facts.get(key) + '\n' + line.slice(2));
      continue;
    }
    const row = line.match(/^- `([^`]+)` (.+)$/);
    check(row && keyFormat.test(row[1]) && !facts.has(row[1]), '关键记录格式异常或键重复，保留原文。');
    key = row[1];
    facts.set(key, row[2]);
  }
  return facts;
}

function requireObject(value, label) {
  check(value && typeof value === 'object' && !Array.isArray(value), label + ' 必须为对象。');
}

export function mergeCheckpoint(oldBody, input) {
  const plain = typeof input === 'string';
  const patch = plain ? { summary: input } : input;
  requireObject(patch, '进度');
  check(Object.keys(patch).every(k => ['summary', 'add', 'replace', 'resolve'].includes(k)), '存在未知的进度字段。');
  const summary = cleanText(patch.summary);
  if (plain && (!oldBody || oldBody === summary)) {
    return { body: summary, changes: [] };
  }

  const facts = readRecords(oldBody);
  const touched = new Set();
  const changes = [];
  for (const action of ['add', 'replace', 'resolve']) {
    if (patch[action] === undefined) {
      continue;
    }
    requireObject(patch[action], action);
    for (const [key, entry] of Object.entries(patch[action])) {
      check(keyFormat.test(key) && !touched.has(key), '记录键无效或同一轮重复变更 ' + key);
      touched.add(key);
      if (action === 'add') {
        const text = cleanText(entry);
        check(!facts.has(key) || facts.get(key) === text, '记录 ' + key + ' 已存在，变更请用 replace 并说明理由。');
        facts.set(key, text);
        continue;
      }
      check(facts.has(key), '未找到记录 ' + key);
      const reason = action === 'replace' ? entry?.reason : entry;
      check(typeof reason === 'string' && reason.trim(), '变更记录 ' + key + ' 必须提供理由或证据。');
      changes.push('- ' + action + ' ' + tick + key + tick + ' — ' + cleanText(reason));
      if (action === 'replace') {
        facts.set(key, cleanText(entry.text));
      } else {
        facts.delete(key);
      }
    }
  }

  const chinese = /\p{Script=Han}/u.test(summary + [...facts.values()].join(''));
  const rows = [...facts].map(([key, value]) =>
    '- ' + tick + key + tick + ' ' + value.replaceAll('\n', '\n  '));
  const block = rows.length ? (chinese ? '## 关键记录' : '## Key facts') + '\n\n' + rows.join('\n') + '\n\n' : '';
  const heading = chinese ? '## 当前进度' : '## Current progress';
  return { body: start + '\n' + block + boundary + '\n' + heading + '\n\n' + summary, changes };
}
