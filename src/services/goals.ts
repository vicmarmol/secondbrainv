import { getGoal } from '@/lib/goals.functions';
export { getGoal, saveGoalSettings, runGoalNow } from '@/lib/goals.functions';
export type GoalState = Awaited<ReturnType<typeof getGoal>>;
