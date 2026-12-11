ALTER TABLE public.conversations ADD COLUMN kind text NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'objetivo'));
ALTER TABLE public.conversations ADD COLUMN goal_week date;
ALTER TABLE public.conversations ADD COLUMN unread boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.conversations.kind IS 'chat = ordinary conversation; objetivo = the weekly conversation where goal runs are posted';
COMMENT ON COLUMN public.conversations.goal_week IS 'Monday (Europe/Madrid) of the week a goal conversation belongs to; null for ordinary conversations';
COMMENT ON COLUMN public.conversations.unread IS 'A goal message arrived and the owner has not opened the conversation yet';
CREATE UNIQUE INDEX conversations_goal_week_idx ON public.conversations (user_id, goal_week) WHERE kind = 'objetivo';

ALTER TABLE public.goals ADD COLUMN auto_ran_on date;
COMMENT ON COLUMN public.goals.auto_ran_on IS 'Day (Europe/Madrid) whose scheduled run was already claimed, so two ticks never run it twice';

ALTER TABLE public.goal_runs ADD COLUMN trigger text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual', 'automatica', 'chat'));
COMMENT ON COLUMN public.goal_runs.trigger IS 'What started the run: the card button, the scheduled reminder or a chat question';