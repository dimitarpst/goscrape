-- One-time offers ("Limit 1 time / ID", "ONLY ONCE", "1x", "FIRST TOP UP") use up the game's first top-up bonus of
-- their tier (Mobile Legends: 50, 150, 250, 500), once per game account. A row here says this person has used that
-- tier, so every one-time offer on it is hidden from them: on the website, in its chat and over MCP. Regular offers of
-- the same size stay.
create table if not exists public.used_one_time_offers (
  email text not null,
  game_id text not null default '130',
  tier integer not null check (tier > 0),
  item_name text,
  seller_name text,
  marked_at timestamptz not null default now(),
  primary key (email, game_id, tier)
);

-- Only the backend's secret key reads and writes it, like every other table (restrict-public-access.sql).
alter table public.used_one_time_offers enable row level security;
revoke all on table public.used_one_time_offers from anon, authenticated;
