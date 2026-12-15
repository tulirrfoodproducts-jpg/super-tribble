-- GheeFlow database schema. Run this in Supabase SQL Editor.
create extension if not exists pgcrypto;

create type public.customer_type as enum ('retail','wholesale','both');
create type public.order_status as enum ('booked','dispatched','delivered','cancelled');
create type public.payment_status as enum ('pending','partial','paid');

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  billing_address text,
  shipping_address text,
  gst_number text,
  customer_type public.customer_type not null default 'retail',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  ghee_type text not null check (ghee_type in ('cow','buffalo','a2','other')),
  pack_size text not null,
  unit text not null default 'unit',
  default_unit_price numeric(12,2) not null default 0 check (default_unit_price >= 0),
  gst_rate numeric(5,2) not null default 0 check (gst_rate >= 0 and gst_rate <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  invoice_number text not null,
  booking_date date not null default current_date,
  dispatch_date date,
  delivery_date date,
  status public.order_status not null default 'booked',
  subtotal numeric(12,2) not null default 0,
  gst_enabled boolean not null default false,
  gst_amount numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, invoice_number),
  check (total_amount >= 0 and subtotal >= 0 and gst_amount >= 0)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id),
  product_name text not null,
  ghee_type text not null,
  pack_size text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  gst_rate numeric(5,2) not null default 0,
  line_subtotal numeric(12,2) generated always as (quantity * unit_price) stored
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null default current_date,
  method text check (method in ('cash','upi','bank_transfer','card','cheque','other')),
  reference_number text,
  notes text,
  created_at timestamptz not null default now()
);

create index customers_owner_name_idx on public.customers(owner_id, name);
create index orders_owner_date_idx on public.orders(owner_id, booking_date desc);
create index orders_owner_status_idx on public.orders(owner_id, status);
create index payments_order_idx on public.payments(order_id);

-- RLS: each signed-in business user sees only their own records.
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;

create policy "own customers" on public.customers for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own products" on public.products for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own orders" on public.orders for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own payments" on public.payments for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Order items are accessible only through an order owned by the signed-in user.
create policy "own order items" on public.order_items for all
using (exists (select 1 from public.orders o where o.id = order_id and o.owner_id = auth.uid()))
with check (exists (select 1 from public.orders o where o.id = order_id and o.owner_id = auth.uid()));

create or replace view public.order_balances as
select o.id, o.owner_id, o.invoice_number, o.customer_id, o.total_amount,
       coalesce(sum(p.amount),0)::numeric(12,2) as amount_paid,
       (o.total_amount - coalesce(sum(p.amount),0))::numeric(12,2) as balance_due,
       case when coalesce(sum(p.amount),0) <= 0 then 'pending'
            when coalesce(sum(p.amount),0) < o.total_amount then 'partial'
            else 'paid' end as payment_status
from public.orders o left join public.payments p on p.order_id = o.id
group by o.id;
