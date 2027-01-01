-- 007 is taken by the saved cards, which are on a branch of their own.

/* ---------- what delivery costs ---------- */
-- The least the rider takes. Buyers never see it. Empty means the charge is fixed.
alter table delivery_areas add column lowest int, add constraint lowest_fits check (lowest >= 0 and lowest <= charge);
-- A place with no charge yet goes to the owner as a question, unless they switch that off.
alter table shops add column ask_new_areas boolean not null default true;
alter table lessons add column place text;
-- Every lower delivery charge a buyer was given. Each one is a chance, except the ones we offer ourselves.
create table delivery_offers (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references chats on delete cascade,
  area text not null,
  price int not null check (price >= 0),
  free boolean not null default false,
  plan_id uuid,
  at timestamptz not null default now()
);
create index on delivery_offers (chat_id, at);
-- More chances, for a person and not for a shop. Kept from the moment they are offered, so we can count who stops there.
create table chance_plans (
  id uuid primary key default gen_random_uuid(),
  app text not null,
  app_user text not null,
  chat_id uuid references chats on delete set null,
  price int not null check (price > 0),
  extra int not null check (extra > 0),
  days int not null check (days > 0),
  test boolean not null,
  offered_at timestamptz not null default now(),
  yes_at timestamptz,
  paid_at timestamptz,
  ends_at timestamptz,
  outside_id text unique,
  url text,
  checked_at timestamptz not null default now()
);
create index on chance_plans (app, app_user, offered_at);
alter table delivery_offers add foreign key (plan_id) references chance_plans on delete set null;

/* ---------- can the buyer receive it now? ---------- */
alter table orders
  add column ready_asked_at timestamptz,
  add column ready_again_at timestamptz,
  add column ready_times int not null default 0,
  add column ready_at timestamptz,
  -- What they said when it was not a yes.
  add column ready_note text not null default '',
  -- The first time the rider was kept back for this order. Never cleared: it is what "trips not wasted" counts.
  add column held_at timestamptz,
  -- The buyer said that they had paid, and nothing had come in.
  add column claimed_at timestamptz;
create index on orders (ready_asked_at) where status = 'packed' and ready_at is null;

/* ---------- why a buyer leaves ---------- */
create table leavers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  chat_id uuid not null references chats on delete cascade,
  asked_at timestamptz not null default now(),
  reason text check (reason in ('price', 'delivery', 'trust', 'other')),
  said text not null default '',
  answered_at timestamptz
);
create index on leavers (chat_id, asked_at);
create index on leavers (shop_id, asked_at);
