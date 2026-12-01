-- Additive: manager note, response timestamp, and read state for need-backup alerts.
alter table public.a2_conversation_alerts
  add column if not exists manager_notes text,
  add column if not exists responded_at timestamptz,
  add column if not exists is_read boolean not null default false;
