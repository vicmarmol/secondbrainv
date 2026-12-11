ALTER TABLE public.alert_rules
  ADD COLUMN next_check_at timestamptz,
  ADD COLUMN check_attempts smallint NOT NULL DEFAULT 0,
  ADD COLUMN check_lease_until timestamptz,
  ADD COLUMN check_garmin text CHECK (check_garmin IN ('al_dia', 'sin_actualizar')),
  ADD COLUMN last_check_error text,
  ADD COLUMN last_check_error_at timestamptz;
COMMENT ON COLUMN public.alert_rules.next_check_at IS 'When the hourly job next checks this rule (its chosen weekdays and time in Europe/Madrid); null until first computed';
COMMENT ON COLUMN public.alert_rules.check_attempts IS 'Attempts of the automatic check that is due: at most two (one retry on the next tick), then the rule moves to its next date';
COMMENT ON COLUMN public.alert_rules.check_lease_until IS 'A scheduler invocation is working on this rule until then, so two never check it at once';
COMMENT ON COLUMN public.alert_rules.check_garmin IS 'Outcome of the Garmin sync stage of the automatic check that is due; null before that stage';
COMMENT ON COLUMN public.alert_rules.last_check_error IS 'Why the last automatic check failed; null after a successful check';
CREATE INDEX alert_rules_due_idx ON public.alert_rules (next_check_at) WHERE active;