import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { workspaceKey } from './workspace.mjs';

const keyFormat = /^r-[a-f0-9]{16}$/;
const marker = '.recycle.json';
const read = file => fs.readFileSync(file, 'utf8');

function check(ok, message) {
  if (!ok) {
    throw new Error(message);
  }
}

// The caller holds the same lock as renumbering. All original metadata remains
// outside the live index and a failed switch is reversible, including directory moves.
function transaction(ctx, plan) {
  const backup = ctx.checkPath(path.join(ctx.store, '.renumber', randomUUID()));
  fs.mkdirSync(backup, { recursive: true });
  const moves = [];
  function move(src, dst) {
    moves.push([ctx.checkPath(src), ctx.checkPath(dst)]);
  }
  function replace(file, text) {
    const staged = path.join(backup, 'new-' + moves.length);
    fs.writeFileSync(staged, text, { flag:'wx', mode:0o600 });
    move(staged, file);
  }
  function retire(file) {
    if (fs.existsSync(ctx.checkPath(file))) {
      move(file, path.join(backup, 'original', path.basename(file)));
    }
  }
  plan({ move, replace, retire });
  fs.writeFileSync(path.join(backup, 'plan.json'), JSON.stringify({moves}, null, 2), {flag:'wx',mode:0o600});
  const applied = [];
  try {
    for (const [src, dst] of moves) {
      ctx.checkPath(src);
      ctx.checkPath(dst);
      check(!fs.existsSync(dst), '目标已存在，不能覆盖 ' + dst);
      fs.mkdirSync(path.dirname(dst), {recursive:true});
      fs.renameSync(src, dst);
      applied.push([src, dst]);
    }
    fs.writeFileSync(path.join(backup,'complete'), 'ok\n', {flag:'wx'});
  } catch (error) {
    const failures = [];
    for (const [src, dst] of applied.reverse()) {
      try {
        check(!fs.existsSync(src), '原路径已占用。');
        fs.renameSync(dst, src);
      } catch {
        failures.push(src);
      }
    }
    check(!failures.length, '回收操作回退不完整，请核对 ' + backup);
    throw error;
  }
}

export function recycle(ctx, root, group, location) {
  const ids = new Set(group.map(row => String(row.info.id)));
  const pointers = new Set(group.map(row => path.basename(ctx.bindingPath(row.info.threadId))));
  for (const name of fs.readdirSync(ctx.sessions)) {
    if (/^thread-[a-f0-9]{20}$/.test(name) && !pointers.has(name)) {
      check(!ids.has(read(ctx.checkPath(path.join(ctx.sessions,name)))), '存在额外会话绑定，暂不回收。');
    }
  }
  transaction(ctx, ({move, replace, retire}) => {
    const names = [...pointers, ...group.map(row => row.info.id + '.json'), root.task + '-last'];
    for (const name of names) {
      const src = path.join(ctx.sessions, name);
      retire(src);
      retire(src + '.bak');
    }
    if (!location) {
      return; // The user already removed a legacy recycled folder.
    }
    const key = 'r-' + randomUUID().replaceAll('-', '').slice(0, 16);
    const recycledAt = new Date().toISOString();
    const meta = {key, title:root.title, recycledAt, workspace:ctx.workspace};
    const dir = location.dir;
    const file = ctx.checkPath(path.join(dir, 'progress.md'));
    const old = read(file).replaceAll('\r\n','\n');
    const heading = '# ' + root.title + '\n\n';
    check(old.startsWith(heading), '资料标题和任务索引不一致，请核对后重试。');
    let body = old.slice(heading.length).replace(/^任务 \d+ · 上次保存于会话 \d+(?:-\d+)? · [^\n]+\n\n/, '');
    // Keep evidence links valid even if this task or a future continuation reuses an ID.
    const labels = new Map();
    for (const id of ids) {
      const evidence = ctx.checkPath(path.join(dir, 'evidence', id));
      if (fs.existsSync(evidence)) {
        const label = 'saved-' + randomUUID().slice(0, 12);
        move(evidence, path.join(dir, 'evidence', label));
        labels.set(id, label);
      }
    }
    body = body.replace(/(^|[\s(`])((?:\.[\\/])?evidence[\\/])(\d+(?:-\d+)?)(?=[\\/])/g,
      (_, start, prefix, id) => start + prefix + (labels.get(id) ?? id));
    move(file, path.join(dir,'history',key + '.md'));
    replace(file, heading + '已回收 · ' + recycledAt + '\n\n' + body);
    replace(path.join(dir,marker), JSON.stringify(meta) + '\n');
    const timestamp = recycledAt.replaceAll(':','-');
    const folder = ctx.slug(root.title) + ' - ' + timestamp;
    const target = path.join(ctx.area, 'recycle', folder);
    move(dir, fs.existsSync(target) ? target + '-' + key : target);
  });
}

export function listRecycled(ctx) {
  const base = ctx.checkPath(path.join(ctx.area, 'recycle'));
  const items = [];
  if (!fs.existsSync(base)) {
    return items;
  }
  for (const folder of fs.readdirSync(base, {withFileTypes:true})) {
    if (!folder.isDirectory()) {
      continue;
    }
    const dir = path.join(base,folder.name);
    const metadata = ctx.checkPath(path.join(dir,marker));
    if (!fs.existsSync(metadata)) {
      continue;
    }
    const item = JSON.parse(read(metadata));
    const file = ctx.checkPath(path.join(dir,'progress.md'));
    if (workspaceKey(item.workspace) === ctx.workspace && keyFormat.test(item.key) && fs.existsSync(file)) {
      items.push({ key:item.key, title:item.title, hasProgress:true, recycledAt:item.recycledAt,
        file, recycled:true });
    }
  }
  return items.sort((a,b) => b.recycledAt.localeCompare(a.recycledAt));
}

export function recycledEntry(ctx, key) {
  check(keyFormat.test(key), '请从回收清单中选择资料，不能输入旧任务号。');
  const matching = listRecycled(ctx).filter(item => item.key === key);
  check(matching.length === 1, '回收资料不存在或有冲突，请重新选择。');
  return matching[0];
}

export function restore(ctx, item, info, text) {
  const dir = path.dirname(item.file);
  transaction(ctx, ({move, replace, retire}) => {
    retire(path.join(dir, marker));
    move(item.file, path.join(dir, 'history', item.key + '-restored.md'));
    replace(item.file, text);
    move(dir, path.join(ctx.area, 'active', info.folder));
    replace(ctx.recordPath(info.id), JSON.stringify(info));
    if (info.threadId) {
      replace(ctx.bindingPath(info.threadId), String(info.id));
    }
  });
}
