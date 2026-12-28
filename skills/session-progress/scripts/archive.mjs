import * as fs from 'node:fs';
import path from 'node:path';
import { indexedThreads, inScope } from './capture-all.mjs';
import { rolloutArchived } from './lifecycle.mjs';
import { hasPendingReview, hasResumeCheckpoint } from './checkpoint.mjs';

// A later resume wins even if the older chat finishes saving last.
function isLatestContinuation(ctx, task) {
  const { info } = task;
  const counter = ctx.checkPath(path.join(ctx.sessions, info.task + '-last'));
  return info.id === info.task + '-' + fs.readFileSync(counter, 'utf8') &&
    info.threadId === ctx.hostKey && !task.archived && !info.codex?.deleted && info.numbered === true &&
    !info.pendingTurn && !hasPendingReview(task.text) && !ctx.batchInitiator();
}

function previousSession(ctx, current, session, threadId) {
  const [task, suffix = '0'] = String(session).split('-');
  if (task !== String(current.task) || Number(suffix) >= Number(current.id.split('-')[1]) ||
      threadId === ctx.hostKey || !ctx.uuid.test(threadId)) {
    return;
  }
  const info = ctx.readInfo(session);
  if (info.task === current.task && info.folder === current.folder && info.threadId === threadId &&
      !info.codex?.deleted && !info.pendingTurn && (info.appTurn || info.history?.turnId) &&
      ctx.boundSession(threadId) === String(session) && !ctx.batchInitiator(threadId)) {
    return info;
  }
}

// A confirmed handoff can use the previous chat's checkpoint. The save fallback
// still needs a checkpoint written by the current continuation.
export function prepareArchive(ctx, task, { confirmed, desktopTurn }) {
  const { info, rev } = task;
  if (!isLatestContinuation(ctx, task)) {
    return;
  }
  const ready = confirmed ? hasResumeCheckpoint(task.text, info.task) : Number.isFinite(ctx.savedTime(task));
  if (!ready) {
    return;
  }
  const candidates = [];
  const bindings = indexedThreads(ctx);
  if (bindings.get(ctx.hostKey) !== info.id) {
    return;
  }
  for (const [threadId, session] of bindings) {
    try {
      const old = previousSession(ctx, info, session, threadId);
      if (old) {
        candidates.push({ session:old.id, threadId });
      }
    } catch {
      // Ignore an inconsistent binding without affecting other chats or the save.
    }
  }
  delete info.archiveOnSave;
  if (desktopTurn && candidates.length) {
    // A title check does not acknowledge the new chat's messages.
    info.archiveTurn = desktopTurn;
    info.archiveRev = rev;
  }
  ctx.write(ctx.recordPath(info.id), JSON.stringify(info));
  return candidates.sort((a, b) => String(a.session).localeCompare(String(b.session), 'en', { numeric:true }));
}

function safeTarget(ctx, current, session, thread, turn) {
  const idle = ['idle','notLoaded'].includes(thread.status?.type ?? thread.status);
  const ended = turn?.completedAt != null && ['completed','failed','interrupted'].includes(turn.status);
  if (!idle || !ended || !turn.id || thread.agentId || !inScope(ctx, thread)) {
    return;
  }
  const old = previousSession(ctx, current, session, thread.id);
  const prefix = (thread.title ?? thread.name ?? '').trim().match(/^\[(\d+(?:-\d+)?)\]/);
  if (old && (!prefix || prefix[1] === String(old.id)) &&
      (turn.id === old.appTurn || turn.id === old.history?.turnId)) {
    return { session:old.id, threadId:thread.id };
  }
}

// Desktop has no stdio dependency. The host supplies the current chat and one
// freshly read candidate, with archive state from the unarchived history list.
export function desktopTarget(ctx, app, rev) {
  try {
    const task = ctx.currentRecord();
    const target = app.target?.thread;
    const turn = app.turns?.[0];
    if (!task || task.rev !== rev || task.info.archiveRev !== rev || !isLatestContinuation(ctx, task) ||
        app.thread.title !== '[' + task.info.id + '] ' + task.info.title ||
        !turn?.id || turn.id !== (task.info.archiveTurn ?? task.info.appTurn) ||
        turn.status !== 'inProgress' || turn.completedAt !== null ||
        target?.kind !== 'codex' || target.hostId !== 'local' || target.archived !== false) {
      return null;
    }
    const bindings = indexedThreads(ctx);
    if (bindings.get(ctx.hostKey) === task.info.id) {
      return safeTarget(ctx, task.info, bindings.get(target.id), target, app.target.turns?.[0]) ?? null;
    }
  } catch {
    // Missing or conflicting metadata never authorizes a sidebar change.
  }
  return null;
}

function archived(thread) {
  return thread.archived ?? rolloutArchived(thread);
}

// Run client I/O after releasing the checkpoint lock. Never retry an uncertain write.
export async function archivePrevious(ctx, task, candidates, client, confirmed) {
  const result = {archived:[], skipped:[], unverified:[]};
  const { info } = task;
  const owner = await client.read(ctx.hostKey);
  if (owner.id !== ctx.hostKey || !inScope(ctx, owner) || owner.agentId || archived(owner) !== false ||
      !['active','notLoaded'].includes(owner.status) ||
      owner.name !== '[' + info.id + '] ' + info.title) {
    throw new Error('无法核实续接会话。');
  }
  const active = await client.latestTurn(owner.id);
  const inProgress = active?.completedAt == null && ['inProgress','interrupted'].includes(active?.status);
  const matches = confirmed ? inProgress : active?.id === info.history?.turnId;
  if (!active?.id || !matches) {
    throw new Error('无法核实续接轮次。');
  }
  for (const { session, threadId } of candidates) {
    try {
      const thread = await client.read(threadId);
      if (thread.id !== threadId || archived(thread) !== false) {
        result.skipped.push(session);
        continue;
      }
      const turn = await client.latestTurn(threadId);
      const current = ctx.currentRecord();
      if (!current || current.rev !== task.rev || current.info.id !== info.id || !isLatestContinuation(ctx, current) ||
          !safeTarget(ctx, current.info, session, thread, turn)) {
        result.skipped.push(session);
        continue;
      }
      await client.archive(threadId);
      const after = await client.read(threadId);
      if (after.id === threadId && archived(after) === true) {
        result.archived.push(session);
      } else {
        result.unverified.push(session);
      }
    } catch {
      result.unverified.push(session);
    }
  }
  return result;
}
