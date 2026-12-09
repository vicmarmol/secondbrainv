CREATE TABLE public.goals (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL,
 active boolean NOT NULL DEFAULT false,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, kind)
);
COMMENT ON TABLE public.goals IS 'One row per user and goal kind (entreno_semanal): whether it is active and its settings.';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goals TO authenticated;
GRANT ALL ON public.goals TO service_role;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own goals: read" ON public.goals FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own goals: add" ON public.goals FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own goals: update" ON public.goals FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own goals: delete" ON public.goals FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Require trial or payment" ON public.goals AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());

CREATE TABLE public.goal_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL,
 ran_at timestamptz NOT NULL DEFAULT now(),
 result jsonb NOT NULL
);
COMMENT ON TABLE public.goal_runs IS 'Every «¿Cómo voy?» calculation of a goal, with its date and the result shown.';
CREATE INDEX goal_runs_user_kind_ran_at_idx ON public.goal_runs (user_id, kind, ran_at DESC);
GRANT SELECT, INSERT, DELETE ON public.goal_runs TO authenticated;
GRANT ALL ON public.goal_runs TO service_role;
ALTER TABLE public.goal_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own goal runs: read" ON public.goal_runs FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own goal runs: add" ON public.goal_runs FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own goal runs: delete" ON public.goal_runs FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Require trial or payment" ON public.goal_runs AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());