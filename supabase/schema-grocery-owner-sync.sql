-- Only server-verified access codes for the same owner may share observations.
create table if not exists public.grocery_price_devices (
 account_hash text primary key,
 owner_name text not null check (owner_name = 'denis')
);
alter table public.grocery_price_devices enable row level security;
revoke all on public.grocery_price_devices from public, anon, authenticated;
grant select, insert on public.grocery_price_devices to service_role;

create or replace function public.grocery_owner_price_page(p_owner text, p_account text, p_offset integer)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
 if p_owner is distinct from 'denis' or p_account is null or p_account !~ '^[a-f0-9]{64}$' or p_offset < 0 then
  raise exception 'Invalid catalog';
 end if;
 insert into public.grocery_price_devices(account_hash, owner_name) values(p_account,p_owner)
 on conflict (account_hash) do nothing;
 return (select coalesce(jsonb_agg(page.payload order by page.id),'[]'::jsonb) from (
  select distinct on (o.id) o.id,o.payload
  from public.grocery_price_devices d join public.grocery_observations o using(account_hash)
  where d.owner_name=p_owner
  order by o.id,o.updated_at desc,o.account_hash
  limit 500 offset p_offset
 ) page);
end $$;
revoke all on function public.grocery_owner_price_page(text,text,integer) from public,anon,authenticated;
grant execute on function public.grocery_owner_price_page(text,text,integer) to service_role;
