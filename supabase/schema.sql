-- Applied via Supabase MCP to project: diamondScraper (czhawvmsdmpphqcnfjme)

create table if not exists public.sellers (
  seller_id text primary key,
  name text not null,
  added_at timestamptz not null default now()
);

create table if not exists public.snapshots (
  id bigserial primary key,
  seller_id text not null references public.sellers (seller_id) on delete cascade,
  game_id text not null default '130',
  game_name text,
  label text not null,
  items_json jsonb not null,
  created_at timestamptz not null default now(),
  unique (seller_id, game_id, label)
);

create table if not exists public.app_meta (
  key text primary key,
  value text not null
);

create index if not exists snapshots_seller_id_idx on public.snapshots (seller_id);
create index if not exists snapshots_game_id_idx on public.snapshots (seller_id, game_id);
create index if not exists snapshots_label_idx on public.snapshots (label desc);

alter table public.sellers enable row level security;
alter table public.snapshots enable row level security;
alter table public.app_meta enable row level security;

create policy "allow_server_sellers" on public.sellers
  for all to anon, authenticated using (true) with check (true);

create policy "allow_server_snapshots" on public.snapshots
  for all to anon, authenticated using (true) with check (true);

create policy "allow_server_meta" on public.app_meta
  for all to anon, authenticated using (true) with check (true);
