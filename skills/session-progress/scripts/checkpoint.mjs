// The live Markdown file is the only source of current facts. History is read on demand.
const start = '<!-- session-progress:records -->';
const boundary = '<!-- session-progress:current -->';
const reviewMark = '<!-- session-progress:review ';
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
  check(!text.includes(start) && !text.includes(boundary) && !text.includes(reviewMark),
    '进度正文包含保留的记录标记。');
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

// A review travels with the shared Markdown across resumes, renames and moves.
// It references a verified history entry, without copying old facts into the live text.
export function hasPendingReview(text) {
  return text.includes('\n' + reviewMark);
}

export function markReview(body, source, hash) {
  const line = reviewMark + [source.file, source.length, source.digest, hash(body)].join(' ') + ' -->';
  return body.replace(boundary, boundary + '\n' + line);
}

export function pendingReview(body, hash) {
  if (!hasPendingReview(body)) {
    return;
  }
  const match = body.match(/\n<!-- session-progress:review (\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-([a-f0-9]{20})\.md) (\d+) ([a-f0-9]{20}) ([a-f0-9]{20}) -->\n/);
  check(match && body.startsWith(boundary, match.index - boundary.length), '复核标记异常，请核对快照和历史。');
  const [, file, previousRev, length, digest, currentDigest] = match;
  const current = body.replace(match[0], '\n');
  check(hash(current) === currentDigest, '待复核的快照正文已变化，请核对历史。');
  return { file, previousRev, length:Number(length), digest, current };
}

const summaryHeading = /^\n## (当前进度|Current progress)\n\n/;

function summaryOf(body) {
  const section = body.split(boundary)[1];
  return section === undefined ? null : section.replace(summaryHeading, '');
}

// Before the new chat has saved, validate the inherited snapshot without rewriting it.
export function hasResumeCheckpoint(text, task) {
  const stamp = text.split('\n', 3)[2]?.match(/^任务 (\d+) · 上次保存于会话 \d+(?:-\d+)? · (.+)$/);
  if (!stamp || stamp[1] !== String(task) || !Number.isFinite(Date.parse(stamp[2]))) {
    return false;
  }
  const body = bodyOf(text);
  readRecords(body);
  const section = body.split(boundary)[1];
  if (section === undefined) {
    return Boolean(body.trim());
  }
  return summaryHeading.test(section) && Boolean(section.replace(summaryHeading, '').trim());
}

export function compareFacts(previous, current) {
  const before = readRecords(previous);
  const after = readRecords(current);
  const changed = Object.create(null);
  let unchanged = 0;
  for (const [key, value] of before) {
    if (after.get(key) === value) {
      unchanged++;
    } else {
      changed[key] = { before:value, after:after.get(key) ?? null };
    }
    after.delete(key);
  }
  return { previousSummary:summaryOf(previous), summary:summaryOf(current), unchanged,
    changed, added:Object.fromEntries(after) };
}

// Every affected key needs a disposition. Never restore a superseded decision by default.
export function finishFactReview(body, review, answer) {
  requireObject(answer, '复核结果');
  check(Object.keys(answer).every(key => ['accept','restore','repair','summary'].includes(key)), '复核字段无效。');
  const { accept = [], restore = [], repair = {} } = answer;
  check(Array.isArray(accept) && Array.isArray(restore), 'accept 和 restore 必须是记录键数组。');
  requireObject(repair, 'repair');
  const remaining = new Set(Object.keys(review.changed));
  const add = Object.create(null);
  const replace = Object.create(null);
  const repairs = Object.keys(repair);
  for (const key of [...accept, ...restore]) {
    check(remaining.delete(key), '复核键重复或不在本次变更中。');
  }
  // A consolidation may need a missing qualifier on its new destination key.
  for (const key of repairs) {
    check(remaining.delete(key) || Object.hasOwn(review.added, key), '只能复核本次变更或新增的记录。');
  }
  check(!remaining.size, '尚未逐项复核 ' + [...remaining].join(', '));
  for (const key of restore) {
    const item = review.changed[key];
    check(item.after === null, '已改写的记录须用 repair 补齐，不能覆盖新决定。');
    add[key] = item.before;
  }
  for (const [key, value] of Object.entries(repair)) {
    if (review.changed[key]?.after === null) {
      add[key] = value;
    } else {
      replace[key] = { text:value, reason:'复核后补全仍有效的信息' };
    }
  }
  const summary = answer.summary === undefined ? review.summary : answer.summary;
  const next = mergeCheckpoint(body, { summary, add, replace });
  next.changes.unshift('- 完成逐项复核 ' + review.previousRev);
  if (accept.length) {
    next.changes.push('- 确认原变更 ' + accept.join(', '));
  }
  if (restore.length) {
    next.changes.push('- 恢复遗漏原文 ' + restore.join(', '));
  }
  if (repairs.length) {
    next.changes.push('- 补齐遗漏 ' + repairs.join(', '));
  }
  if (answer.summary !== undefined) {
    next.changes.push('- 复核后补全摘要');
  }
  return next;
}

// Only signal a review. Removing facts always requires explicit keys and reasons.
export function needsFactReview(text) {
  const end = text.indexOf(boundary);
  if (end < 0) {
    return false;
  }
  const records = text.slice(0, end);
  return records.length >= 6000 || (records.match(/^- `/gm) ?? []).length >= 24;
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
  const body = start + '\n' + block + boundary + '\n' + heading + '\n\n' + summary;
  // Check every serialized value, including untouched facts, before replacing a checkpoint.
  const parsed = readRecords(body);
  check(parsed.size === facts.size && [...facts].every(([key, value]) => parsed.get(key) === value),
    '关键记录回读不一致，保留原快照。');
  return { body, changes };
}
