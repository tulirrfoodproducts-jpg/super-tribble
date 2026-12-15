alter type public.order_status add value if not exists 'processing';
create table public.saved_gst_rates (
 owner_id uuid not null references auth.users(id) on delete cascade,
 rate numeric(5,2) not null check (rate>0 and rate<=100),
 primary key(owner_id,rate)
);
alter table public.saved_gst_rates enable row level security;
create policy seller_rates on public.saved_gst_rates for all to authenticated using(owner_id=auth.uid());
grant select,insert on public.saved_gst_rates to authenticated;
insert into public.saved_gst_rates select distinct o.owner_id,i.gst_rate
from public.orders o join public.order_items i on o.id=i.order_id where i.gst_rate between 0.01 and 100;
alter table public.orders add column charges jsonb not null default '[]',
  add column sale_type public.customer_type;
alter table public.payments drop constraint payments_amount_check,
  add constraint nonzero_amount check(amount <> 0),
  add column reversal_of uuid unique references public.payments(id);
create table public.production_costs (
  order_id uuid primary key references public.orders(id) on delete cascade,
  entries jsonb not null default '[]',
  adjustment numeric(12,2) not null default 0
);
alter table public.production_costs enable row level security;
create policy seller_costs on public.production_costs for all to authenticated
using(exists(select 1 from public.orders o where o.id=order_id and o.owner_id=auth.uid()));
grant select,insert,update on public.production_costs to authenticated;
create or replace view public.order_balances with (security_invoker=true) as
select o.id,o.owner_id,o.invoice_number,o.customer_id,o.total_amount,
 coalesce(sum(p.amount),0)::numeric(12,2) amount_paid,
 (o.total_amount-coalesce(sum(p.amount),0))::numeric(12,2) balance_due,
 case when coalesce(sum(p.amount),0)>=o.total_amount then 'paid' else 'due' end payment_status
from public.orders o left join public.payments p on p.order_id=o.id and p.owner_id=o.owner_id group by o.id;

-- Serialize payment changes and retain the original entries.
revoke update,delete,truncate on public.payments from authenticated,anon;
revoke delete,truncate on public.orders from authenticated,anon;
create function public.guard_receipt() returns trigger language plpgsql security invoker
set search_path=public,pg_temp as $$
declare ceiling_amount numeric; balance numeric;
begin
 select total_amount into strict ceiling_amount from orders
 where id=new.order_id and owner_id=new.owner_id for update;
 if new.reversal_of is not null and not exists(
   select 1 from payments where id=new.reversal_of and order_id=new.order_id
   and owner_id=new.owner_id and reversal_of is null and amount=-new.amount
 ) then raise exception 'Invalid reversal'; end if;
 select coalesce(sum(amount),0)+new.amount into balance from payments
 where order_id=new.order_id and owner_id=new.owner_id;
 if balance<0 or balance>ceiling_amount then raise exception 'Paid amount must be between zero and the bill total'; end if;
 update orders set updated_at=clock_timestamp() where id=new.order_id;
 return new;
end $$;
create trigger guard_receipt before insert on public.payments for each row execute function public.guard_receipt();

create function public.change_payment(oid uuid, expected numeric, target numeric default null, undo uuid default null)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare seller uuid:=auth.uid(); paid numeric; delta numeric;
begin
 perform 1 from orders where id=oid and owner_id=seller for update;
 if not found then raise exception 'Order unavailable'; end if;
 select coalesce(sum(amount),0) into paid from payments where order_id=oid and owner_id=seller;
 if paid is distinct from expected then raise exception 'Payment changed. Refresh before retrying.'; end if;
 if undo is not null then
  select -amount into strict delta from payments where id=undo and order_id=oid and owner_id=seller and reversal_of is null;
 else
  delta:=round(target,2)-paid;
 end if;
 if delta<>0 then
  insert into payments(order_id,owner_id,amount,method,notes,reversal_of)
  values(oid,seller,delta,'other',case when undo is not null then 'Rollback' when delta<0 then 'Correction' else 'Payment' end,undo);
 end if;
end $$;

create function public.save_bill(d jsonb) returns uuid language plpgsql security invoker
set search_path=public,pg_temp as $$
declare
 seller uuid:=auth.uid(); oid uuid:=(d->>'id')::uuid; cid uuid:=(d->>'customerId')::uuid;
 pid uuid; line jsonb; totals numeric:=0; tax numeric:=0; extras numeric:=0;
 rate numeric(5,2):=coalesce(nullif(d->>'rate','')::numeric,0);
 rebate numeric(12,2):=coalesce(nullif(d->>'discount','')::numeric,0);
 paid numeric(12,2):=(d->>'paid')::numeric; grand numeric;
 kind customer_type:=(d->>'kind')::customer_type;
 nm text:=trim(d->>'name'); mobile text:=d->>'phone'; title text; category text; pack text;
 qty numeric(12,3); price numeric(12,2); base numeric; old_version timestamptz;
begin
 if seller is null or coalesce(nm,'')='' or coalesce(mobile,'') !~ '^[0-9]{10}$'
 or rate not between 0 and 100 or rebate<0 or paid is null or coalesce(jsonb_array_length(d->'items'),0)=0
 then raise exception 'Check customer, mobile, products and amounts'; end if;
 if oid is not null then
  select updated_at into strict old_version from orders where id=oid and owner_id=seller for update;
  if old_version is distinct from (d->>'version')::timestamptz then raise exception 'Order changed. Refresh before editing.'; end if;
 end if;
 if cid is null then
  select id into cid from customers where owner_id=seller and phone=mobile and lower(name)=lower(nm) limit 1;
 end if;
 if cid is null then
  insert into customers(owner_id,name,phone,customer_type) values(seller,nm,mobile,kind) returning id into cid;
 elsif (d->>'customerId') is not null then
  update customers set name=nm,phone=mobile,customer_type=kind,updated_at=now()
   where id=cid and owner_id=seller and updated_at=(d->>'customerVersion')::timestamptz;
  if not found then raise exception 'Customer changed. Refresh before editing.'; end if;
 end if;
 if oid is null then
  insert into orders(owner_id,customer_id,invoice_number) values(seller,cid,'TG-'||to_char(now(),'YYYYMMDD')||'-'||upper(left(gen_random_uuid()::text,8))) returning id into oid;
 end if;
 if rate>0 then insert into saved_gst_rates values(seller,rate) on conflict do nothing; end if;
 delete from order_items where order_id=oid and id in
 (select value::uuid from jsonb_array_elements_text(d->'removed'));
 for line in select value from jsonb_array_elements(d->'items') loop
  title:=trim(line->>'name'); qty:=(line->>'qty')::numeric; price:=(line->>'price')::numeric;
  if coalesce(title,'')='' or coalesce(qty,0)<=0 or coalesce(price,-1)<0 then raise exception 'Invalid product'; end if;
  select id,ghee_type,pack_size into pid,category,pack from products where owner_id=seller and lower(name)=lower(title) order by created_at desc limit 1;
  if pid is null then
   category:=case when title ilike '%buffalo%' then 'buffalo' when title ilike '%a2%' then 'a2' when title ilike '%cow%' then 'cow' else 'other' end;
   pack:=coalesce(substring(lower(title) from '\d+(?:\.\d+)?\s*(?:ml|litres?|liters?|l|kg|g)\M'),'Custom');
   insert into products(owner_id,name,ghee_type,pack_size,unit,default_unit_price,gst_rate)
   values(seller,title,category,pack,case when kind='wholesale' then 'tin' else 'unit' end,price,rate) returning id into pid;
  end if;
  base:=round(qty*price,2); totals:=totals+base; tax:=tax+round(base*rate/100,2);
  if line->>'id' is null then
   insert into order_items(order_id,product_id,product_name,ghee_type,pack_size,quantity,unit_price,gst_rate)
   values(oid,pid,title,category,pack,qty,price,rate);
  else
   update order_items set product_id=pid,product_name=title,ghee_type=category,pack_size=pack,quantity=qty,unit_price=price,gst_rate=rate
   where id=(line->>'id')::uuid and order_id=oid;
   if not found then raise exception 'Invalid product line'; end if;
  end if;
 end loop;
 if (select count(*) from order_items where order_id=oid)<>jsonb_array_length(d->'items') then raise exception 'Order lines changed'; end if;
 for line in select value from jsonb_array_elements(d->'charges') loop
  if coalesce(trim(line->>'name'),'')='' or coalesce((line->>'amount')::numeric,-1)<0 then raise exception 'Invalid charge'; end if;
  extras:=extras+round((line->>'amount')::numeric,2);
 end loop;
 grand:=totals+tax+extras-rebate;
 if paid<0 or paid>grand then raise exception 'Check payment or discount'; end if;
 update orders set customer_id=cid,sale_type=kind,subtotal=totals,gst_enabled=rate>0,gst_amount=tax,
 charges=d->'charges',discount=rebate,total_amount=grand,updated_at=clock_timestamp() where id=oid;
 perform change_payment(oid,(d->>'expected')::numeric,paid);
 return oid;
end $$;
revoke execute on function public.save_bill(jsonb), public.change_payment(uuid,numeric,numeric,uuid) from public,anon;
grant execute on function public.save_bill(jsonb), public.change_payment(uuid,numeric,numeric,uuid) to authenticated;
