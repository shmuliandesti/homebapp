CREATE TABLE public.push_subscriptions (
  endpoint text PRIMARY KEY,
  vault text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_vault_idx ON public.push_subscriptions (vault);
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.push_reminders (
  vault text NOT NULL,
  key text NOT NULL,
  fire_at timestamptz NOT NULL,
  payload text NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (vault, key)
);
CREATE INDEX push_reminders_due_idx ON public.push_reminders (fire_at) WHERE sent_at IS NULL;
GRANT ALL ON public.push_reminders TO service_role;
ALTER TABLE public.push_reminders ENABLE ROW LEVEL SECURITY;