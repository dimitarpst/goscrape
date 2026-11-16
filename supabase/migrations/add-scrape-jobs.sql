-- Scrapes run on the server as jobs, so they keep going with the tab closed and
-- can be started by the website or by an AI through the MCP connector.
-- One row per run; `progress` holds the live per-seller state the UI shows.
begin;

create table if not exists public.scrape_jobs (
    id bigint generated always as identity primary key,
    status text not null default 'queued'
        check (status in ('queued', 'running', 'done', 'failed', 'stopped')),
    game_id text not null default '130',
    seller_ids text[] not null,
    -- { pagesDone, pagesTotal, sellers: [{ sellerId, name, status, page, totalPages, items, snapshotId, error }] }
    progress jsonb not null default '{}'::jsonb,
    requested_by text not null default 'web',
    attempts integer not null default 0,
    error text,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz,
    updated_at timestamptz not null default now()
);

create index if not exists scrape_jobs_status_created_idx
    on public.scrape_jobs (status, created_at);

-- Only the server's secret key reads or writes jobs, like every other table.
revoke all on table public.scrape_jobs from anon, authenticated;
alter table public.scrape_jobs enable row level security;

commit;
