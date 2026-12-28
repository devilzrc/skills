// The local app-server exposes thread metadata, public messages and title operations.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { version } from './version.mjs';

function metadata(thread) {
  const { id, name, cwd, createdAt, updatedAt, source, status, parentThreadId, ephemeral } = thread;
  return { id, name, cwd, createdAt, updatedAt, source, status: status?.type, parentThreadId, ephemeral,
    agentId:thread.agentId, path:thread.path };
}

// Fetch turn headers first. A saved item can be followed by more items in that same turn.
export function historyReader(call) {
  async function* pages(method, params) {
    const cursors = new Set();
    let cursor = params.cursor ?? null;
    do {
      const page = await call(method, { ...params, cursor });
      const next = page.nextCursor;
      if (!Array.isArray(page.data) || (next != null &&
          (!page.data.length || typeof next !== 'string' || !next || cursors.has(next)))) {
        throw new Error('会话历史分页不完整，已停止。');
      }
      yield* page.data;
      cursor = next;
      cursors.add(cursor);
    } while (cursor);
  }

  const deferred = { commandExecution: true, mcpToolCall: true };
  async function readItem(threadId, turnId, itemId, deferOutput) {
    const { data } = await call('thread/items/read', {
      threadId, turnId, itemIds: [itemId], deferImages: true, deferOutput,
    });
    if (data.length !== 1 || data[0].turnId !== turnId || data[0].item?.id !== itemId) {
      throw new Error('找不到历史位置，请核对会话后从头回查。');
    }
    return data[0];
  }

  async function* turns(threadId, after, full) {
    const pending = [];
    const seen = new Set();
    for await (const turn of pages('thread/turns/list', {
      threadId, sortDirection: after ? 'desc' : 'asc', limit: full ? 8 : 100, itemsView: full ? 'full' : 'notLoaded',
    })) {
      if (!turn?.id || seen.has(turn.id)) {
        throw new Error('会话轮次无效或重复，请重新读取。');
      }
      seen.add(turn.id);
      if (!after) {
        yield turn;
        continue;
      }
      pending.push(turn);
      if (turn.id === after.turnId) {
        break;
      }
    }
    if (after && !seen.has(after.turnId)) {
      throw new Error('找不到已保存的历史轮次，请核对后用 --from-start 回查。');
    }
    yield* pending.reverse();
  }

  async function* items(threadId, after) {
    let started = false;
    try {
      for await (const turn of turns(threadId, after, false)) {
        const turnId = turn.id;
        let cursor = null;
        if (after && turnId === after.turnId) {
          const previous = await readItem(threadId, turnId, after.itemId, deferred);
          started = true;
          yield previous;
          cursor = { type: 'item', itemId: after.itemId };
        }
        for await (const entry of pages('thread/items/list', {
          threadId, turnId, cursor, limit: 100, sortDirection: 'asc', deferImages: true, deferOutput: deferred,
        })) {
          if (entry.turnId !== turnId) {
            throw new Error('历史分页返回了错误的轮次。');
          }
          started = true;
          yield entry;
        }
      }
      return;
    } catch (error) {
      // Some stores only support thread/turns/list. Never fall back on a broken or partial read.
      if (started || !/unsupported|not supported|only supported|does not support|method not found|unknown (method|variant)|requires experimentalApi/i.test(error.message)) {
        throw error;
      }
    }
    for await (const turn of turns(threadId, after, true)) {
      if (!Array.isArray(turn.items) || (turn.itemsView && turn.itemsView !== 'full')) {
        throw new Error('旧版会话未返回完整记录。');
      }
      const first = after && turn.id === after.turnId ? turn.items.findIndex(item => item.id === after.itemId) : 0;
      if (first < 0) {
        throw new Error('找不到历史位置，请核对后用 --from-start 回查。');
      }
      for (let i = first; i < turn.items.length; i++) {
        yield { turnId: turn.id, item: turn.items[i] };
      }
    }
  }
  return { items, readItem };
}

export async function connectCodex(timeout = 20000, history = false) {
  const proc = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const pending = new Map();
  let sequence = 0;
  let failure;
  function fail(error) {
    failure = error;
    for (const request of pending.values()) {
      request.reject(error);
    }
    pending.clear();
  }
  proc.on('error', fail);
  proc.stdin.on('error', fail);
  proc.on('exit', () => fail(new Error('Codex app-server 已退出，无法读取本地会话。')));
  const lines = createInterface({ input: proc.stdout });
  lines.on('line', line => {
    let response;
    try {
      response = JSON.parse(line);
    } catch {
      fail(new Error('Codex app-server 返回了无法解析的响应。'));
      return;
    }
    const request = pending.get(response.id);
    if (request && !response.method) {
      if (response.error) {
        request.reject(new Error(response.error.message));
      } else {
        request.resolve(response.result);
      }
    }
  });

  async function call(method, params) {
    if (failure) {
      throw failure;
    }
    const id = ++sequence;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        timer = setTimeout(() => reject(new Error(method + ' 超时，请检查客户端连接。')), timeout);
        proc.stdin.write(JSON.stringify({ id, method, params }) + '\n');
      });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }

  function close() {
    proc.stdin.end();
    setTimeout(() => {
      if (proc.exitCode === null) {
        proc.kill();
      }
    }, 1500).unref();
  }

  try {
    await call('initialize', { clientInfo: { name: 'session_progress', version },
      capabilities: history ? { experimentalApi: true } : undefined });
    proc.stdin.write('{"method":"initialized","params":{}}\n');
  } catch (error) {
    close();
    throw error;
  }

  return {
    close,
    ...historyReader(call),
    async *threads() {
      for (const archived of [false, true]) {
        let cursor = null;
        do {
          const page = await call('thread/list', {
            cursor, limit: 100, archived, modelProviders: [],
            sourceKinds: ['cli', 'vscode', 'exec', 'appServer', 'unknown'],
          });
          for (const thread of page.data) {
            yield { ...metadata(thread), archived };
          }
          cursor = page.nextCursor;
        } while (cursor);
      }
    },
    async read(threadId) {
      const { thread } = await call('thread/read', { threadId, includeTurns: false });
      return metadata(thread);
    },
    async opening(threadId) {
      const page = await call('thread/turns/list', {
        threadId, limit: 2, sortDirection: 'asc', itemsView: 'notLoaded',
      });
      const first = page.data[0];
      return {
        turnId: first?.id,
        fresh: page.data.length === 1 && !page.nextCursor && first.completedAt == null &&
          (first.status === 'inProgress' || first.status === 'interrupted'),
      };
    },
    async latestTurn(threadId) {
      const page = await call('thread/turns/list', {
        threadId, limit: 1, sortDirection: 'desc', itemsView: 'notLoaded',
      });
      return page.data[0];
    },
    async rename(threadId, name) {
      await call('thread/name/set', { threadId, name });
    },
    async unarchive(threadId) {
      await call('thread/unarchive', { threadId });
    },
    async archive(threadId) {
      await call('thread/archive', { threadId });
    },
  };
}
