create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id bigserial primary key,
  session_id uuid not null references public.chat_sessions (id) on delete cascade,
  client_id text,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  actions jsonb,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_session_id_idx on public.chat_messages (session_id, created_at);
create index if not exists chat_sessions_updated_at_idx on public.chat_sessions (updated_at desc);

alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;

create policy "allow_server_chat_sessions" on public.chat_sessions
  for all to anon, authenticated using (true) with check (true);

create policy "allow_server_chat_messages" on public.chat_messages
  for all to anon, authenticated using (true) with check (true);
