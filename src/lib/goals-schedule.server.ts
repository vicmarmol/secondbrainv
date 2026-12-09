import { madridDate } from './calendar-events';
import { WEEKLY_TRAINING, readGoalSettings, reminderDue } from './goals';
import { runGoal } from './goals.server';
import { hasAccess } from './sync/scheduler.server';
import type { Db } from './sync/types';

/** Reminders are started for this long in one invocation; the rest wait for the next one. */
const SLICE_MS = 10_000;

/**
 * The scheduled run of one user's goal. The day is claimed first, in one conditional update, so two ticks (or a tick
 * and its continuation) never run the same reminder twice; a run that fails keeps its claim and is not retried that day.
 */
export async function runAutomaticGoal(db: Db, userId: string, now: Date): Promise<boolean> {
 const today = madridDate(now);
 const claimed = await db.from('goals').update({ auto_ran_on: today }).eq('user_id', userId).eq('kind', WEEKLY_TRAINING).eq('active', true).or(`auto_ran_on.is.null,auto_ran_on.neq.${today}`).select('user_id');
 if (claimed.error) throw new Error('No se ha podido reservar el aviso de hoy.');
 if (!claimed.data?.length) return false;
 await runGoal(db, userId, now, 'automatica');
 return true;
}

/**
 * Part of the hourly tick: runs «¿Cómo voy?» for every active goal whose reminder day and time have come (Spain).
 * One user's failure is logged and never stops the others, like a sync run.
 */
export async function runDueGoals(db: Db, now = new Date()): Promise<{ ran: number; failed: number; more: boolean }> {
 const { data, error } = await db.from('goals').select('user_id,settings,auto_ran_on').eq('kind', WEEKLY_TRAINING).eq('active', true);
 if (error) throw error;
 const due = (data ?? []).filter(row => reminderDue(readGoalSettings(row.settings), now, row.auto_ran_on));
 const deadline = Date.now() + SLICE_MS;
 let ran = 0, failed = 0;
 for (const row of due) {
  if (Date.now() > deadline) return { ran, failed, more: true };
  try {
   if (!await hasAccess(db, row.user_id)) continue;
   if (await runAutomaticGoal(db, row.user_id, new Date())) ran++;
  } catch (e) {
   failed++;
   console.error('scheduled goal run failed', e instanceof Error ? e.message : e);
  }
 }
 return { ran, failed, more: false };
}
