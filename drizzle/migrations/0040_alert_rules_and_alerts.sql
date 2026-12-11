CREATE TABLE public.alert_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 metric text NOT NULL CHECK (metric IN ('entrenos', 'pasos')),
 settings jsonb NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.alert_rules IS 'Avisos: one row per rule a user saved (weekly target of a metric, check days and time, training hours). active=false means paused.';
CREATE INDEX alert_rules_user_created_idx ON public.alert_rules (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alert_rules TO authenticated;
GRANT ALL ON public.alert_rules TO service_role;
ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own alert rules: read" ON public.alert_rules FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own alert rules: add" ON public.alert_rules FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own alert rules: update" ON public.alert_rules FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own alert rules: delete" ON public.alert_rules FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Require trial or payment" ON public.alert_rules AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());

CREATE TABLE public.alerts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 rule_id uuid NOT NULL REFERENCES public.alert_rules(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 result jsonb NOT NULL,
 read boolean NOT NULL DEFAULT false,
 trigger text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual', 'automatica'))
);
COMMENT ON TABLE public.alerts IS 'Avisos: every check of a rule, with the exact result shown and whether its owner has seen it.';
CREATE INDEX alerts_user_created_idx ON public.alerts (user_id, created_at DESC);
CREATE INDEX alerts_rule_idx ON public.alerts (rule_id);
CREATE INDEX alerts_user_unread_idx ON public.alerts (user_id) WHERE NOT read;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alerts TO authenticated;
GRANT ALL ON public.alerts TO service_role;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own alerts: read" ON public.alerts FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own alerts: add" ON public.alerts FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own alerts: update" ON public.alerts FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own alerts: delete" ON public.alerts FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Require trial or payment" ON public.alerts AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());

-- «Entreno semanal» becomes a training rule with the settings each user had.
INSERT INTO public.alert_rules (user_id, metric, settings, active, created_at)
SELECT user_id, 'entrenos', settings, active, created_at FROM public.goals WHERE kind = 'entreno_semanal';
COMMENT ON TABLE public.goals IS 'DEPRECATED: replaced by alert_rules (each entreno_semanal row was copied there as an entrenos rule).';
COMMENT ON COLUMN public.goals.auto_ran_on IS 'DEPRECATED: scheduled goal runs were retired with the move to alert_rules.';