ALTER TABLE public.push_reminders ADD COLUMN recipient text;
CREATE INDEX push_reminders_recipient_idx ON public.push_reminders(vault, recipient);