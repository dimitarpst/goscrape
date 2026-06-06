-- Run once in Supabase SQL editor (or via MCP) before restarting the server.

alter table public.snapshots
  add column if not exists game_id text not null default '130';

alter table public.snapshots
  add column if not exists game_name text;

alter table public.snapshots
  drop constraint if exists snapshots_seller_id_label_key;

create unique index if not exists snapshots_seller_game_label_uidx
  on public.snapshots (seller_id, game_id, label);

create index if not exists snapshots_game_id_idx
  on public.snapshots (seller_id, game_id);

update public.snapshots
set
  game_id = coalesce(game_id, '130'),
  game_name = coalesce(game_name, 'Mobile Legends: Bang Bang')
where game_name is null
  and (
    items_json::text ilike '%diamond%'
    or items_json::text ilike '%mobile legends%'
    or items_json::text ilike '%bang bang%'
  );

update public.snapshots
set
  game_id = '525',
  game_name = 'Punishing: Gray Raven'
where items_json::text ilike '%gray raven%'
   or items_json::text ilike '% RC%';
