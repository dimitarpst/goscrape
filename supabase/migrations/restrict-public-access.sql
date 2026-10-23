-- Public visitors read through the Node API. Only the backend's secret key
-- should access these tables directly. This keeps existing data intact.
begin;
revoke all on table public.sellers, public.snapshots, public.app_meta,
    public.chat_sessions, public.chat_messages from anon, authenticated;
drop policy if exists "allow_server_sellers" on public.sellers;
drop policy if exists "allow_server_snapshots" on public.snapshots;
drop policy if exists "allow_server_meta" on public.app_meta;
drop policy if exists "allow_server_chat_sessions" on public.chat_sessions;
drop policy if exists "allow_server_chat_messages" on public.chat_messages;
alter table public.sellers enable row level security;
alter table public.snapshots enable row level security;
alter table public.app_meta enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
commit;
