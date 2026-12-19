import * as fs from 'node:fs';
import { createHash } from 'node:crypto';

const begin = '# >>> session-progress:codex-hooks >>>';
const end = '# <<< session-progress:codex-hooks <<<';
const digest = text => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');

// Only identify table declarations. Leave user fields, comments and [hooks.state]
// byte-for-byte intact. A header in a multiline prompt is not a table.
function hasInlineHooks(text, file) {
  let multiline;
  let section = '';
  let found = false;
  for (const line of text.split(/\r?\n/)) {
    if (!multiline) {
      const header = line.match(/^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(?:#.*)?$/);
      if (header) {
        section = header[1].split(/\s*\.\s*/).map(k => k.replace(/^["']|["']$/g, '')).join('.');
        if (section.startsWith('hooks.') && !/^hooks\.state(?:\.|$)/.test(section)) {
          found = true;
        }
      } else if ((!section && /^\s*["']?hooks["']?\s*(?:=|\.\s*["']?[A-Z])/.test(line)) ||
                 (section === 'hooks' && /^\s*["']?[A-Z]\w*["']?\s*=/.test(line))) {
        throw new Error('Hook 使用了内联对象或数组，不能安全追加。请先转换为 [[hooks.事件名]] 格式 ' + file);
      }
    }
    for (let i = 0; i < line.length; i++) {
      if (multiline) {
        if (multiline === '"""' && line[i] === '\\') {
          i++;
        } else if (line.startsWith(multiline, i)) {
          i += 2;
          multiline = undefined;
        }
      } else if (line[i] === '#') {
        break;
      } else if (line[i] === "'" || line[i] === '"') {
        const quote = line[i];
        if (line.startsWith(quote.repeat(3),i)) {
          multiline = quote.repeat(3);
          i += 2;
        } else {
          while (++i < line.length && line[i] !== quote) {
            if (quote === '"' && line[i] === '\\') {
              i++;
            }
          }
        }
      }
    }
  }
  if (multiline) {
    throw new Error('多行字符串未结束，请检查 ' + file);
  }
  return found;
}

export function tomlLayer(file, owner) {
  if (!fs.existsSync(file)) {
    if (owner) {
      throw new Error('找不到已登记的 Hook 配置 ' + file);
    }
    return null;
  }
  const original = fs.readFileSync(file);
  const text = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(original);
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  let before = text;
  let after = '';
  const start = text.indexOf(begin);
  const stop = text.indexOf(end);
  if (owner || start !== -1 || stop !== -1) {
    const right = stop + end.length;
    const block = text.slice(start, right);
    const unique = start >= 0 && stop > start && start === text.lastIndexOf(begin) && stop === text.lastIndexOf(end);
    const ownLines = (start === 0 || text[start-1] === '\n') && (right === text.length || /^\r?\n/.test(text.slice(right)));
    if (!owner || !unique || !ownLines || digest(block) !== owner.digest) {
      throw new Error('Session Progress Hook 已被修改或标记不完整，未覆盖 ' + file);
    }
    before = text.slice(0,start);
    after = text.slice(right).replace(/^\r?\n/, '');
    if (owner.separator && (!after || /^\r?\n/.test(after))) {
      before = before.replace(/\r?\n$/, '');
    }
  }
  const inline = hasInlineHooks(before + after, file);
  return {file, original, text, before, after, nl, inline};
}

export function planToml(layer, definitions = []) {
  const {file, original, text, before, after, nl} = layer;
  const separator = Boolean(before && !before.endsWith('\n'));
  let updated = before + after;
  let owner;
  if (definitions.length) {
    if (/^\s*command(?:_windows|Windows)?\s*=.*session-progress[\\/]scripts[\\/](?:progress\.mjs|run\.(?:ps1|sh))/im.test(updated)) {
      throw new Error('检测到手动配置的 Session Progress Hook，已停止以免重复注册 ' + file);
    }
    const lines = [begin];
    for (const [event, group] of definitions) {
      lines.push('[[hooks.' + event + ']]');
      if (group.matcher !== undefined) {
        lines.push('matcher = ' + JSON.stringify(group.matcher));
      }
      for (const hook of group.hooks) {
        lines.push('[[hooks.' + event + '.hooks]]');
        for (const [key, value] of Object.entries(hook)) {
          lines.push(key + ' = ' + JSON.stringify(value).replaceAll('\x7f','\\u007f'));
        }
      }
    }
    const block = [...lines, end].join(nl);
    owner = {format:'toml',digest:digest(block),separator};
    updated = before + (separator ? nl : '') + block + nl + after;
  }
  return {owner, edit:updated === text ? null : {file, original, updated, exists:true}};
}
