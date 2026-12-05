alter table public.grocery_vision_requests
 add column if not exists root_request_id text;

create index if not exists grocery_vision_attempts
 on public.grocery_vision_requests(account_hash, root_request_id, created_at desc)
 where root_request_id is not null;

create or replace function public.reserve_grocery_vision_attempt(
 p_account text, p_request text, p_retry text
)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 latest public.grocery_vision_requests%rowtype;
 next_request text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_account,0));
 select * into latest
 from public.grocery_vision_requests
 where account_hash=p_account and (request_id=p_request or root_request_id=p_request)
 order by created_at desc limit 1;

 if found then
  if latest.status='pending' and latest.created_at < now() - interval '10 minutes' then
   update public.grocery_vision_requests set status='failed'
   where account_hash=p_account and request_id=latest.request_id and status='pending'
   returning * into latest;
   if not found then
    select * into strict latest from public.grocery_vision_requests
    where account_hash=p_account and (request_id=p_request or root_request_id=p_request)
    order by created_at desc limit 1;
   end if;
  end if;
  if latest.status<>'failed' or latest.request_id is distinct from p_retry then
   return jsonb_build_object('reserved',false,'status',latest.status,
    'response',latest.response,'request_id',latest.request_id);
  end if;
  next_request := encode(sha256(convert_to(latest.request_id || ':retry','UTF8')), 'hex');
 elsif p_retry is not null then
  return jsonb_build_object('reserved',false,'status','missing');
 else
  next_request := p_request;
 end if;

 if (select count(*) from public.grocery_vision_requests
     where account_hash=p_account
       and created_at>=date_trunc('day',now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow')>=30 then
  return jsonb_build_object('reserved',false,'status','daily_limit');
 end if;
 insert into public.grocery_vision_requests(account_hash,request_id,status,root_request_id)
 values(p_account,next_request,'pending',case when p_retry is not null then p_request end);
 return jsonb_build_object('reserved',true,'request_id',next_request);
end; $$;

revoke all on function public.reserve_grocery_vision_attempt(text,text,text) from public,anon,authenticated;
grant execute on function public.reserve_grocery_vision_attempt(text,text,text) to service_role;
