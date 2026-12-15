-- A minimal RPC used by the scheduled keep-alive job. It reads no application data.
create or replace function public.keep_alive()
returns json
language sql
volatile
as $$
  select json_build_object('status', 'ok', 'checked_at', now());
$$;

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon;
