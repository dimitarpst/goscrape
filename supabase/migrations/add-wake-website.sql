-- Wakes the website on Render's free plan from the database, for scrapes the MCP connector queues while it sleeps.
-- Render answers a sleeping free service's wake-up from a Cloudflare Worker with 429 Too Many Requests and stays
-- asleep (16 Nov 2026), but a request from Supabase boots it (17 Nov 2026: 200 after ~70 s, booting 14 s in). The
-- connector calls this through rpc("wake_website"). pg_net sends the request in the background and keeps it open up
-- to 60 s, so Render holds it through the boot; the answer lands in net._http_response.
begin;

create extension if not exists pg_net with schema extensions;

create or replace function public.wake_website()
returns bigint
language sql
security definer
set search_path = ''
as $$
    select net.http_get(
        url := 'https://goscrape-isv4.onrender.com/healthz',
        timeout_milliseconds := 60000
    );
$$;

-- Only the backend's secret key calls it, like every table (restrict-public-access.sql).
revoke all on function public.wake_website() from public, anon, authenticated;
grant execute on function public.wake_website() to service_role;

commit;
