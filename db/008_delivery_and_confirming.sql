-- 007 is taken by the saved cards, which are on a branch of their own.

/* ---------- who delivers, and what it costs ---------- */
-- Delivery stays inside one state. Empty means that the seller has not said which.
alter table shops add column state text not null default '';
-- The seller's own riders. Ahia writes to them on Telegram once they have opened their link.
create table riders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  phone text not null default '',
  telegram text,
  link_hash text unique,
  link_until timestamptz,
  created_at timestamptz not null default now()
);
create index on riders (shop_id);
create index on riders (telegram);
insert into riders (shop_id, name) select distinct shop_id, courier from delivery_areas where courier <> '';
-- An area is a zone: one price, and the lowest that the rider takes there. Empty means the price is fixed.
alter table delivery_areas
  add column lowest int,
  add column rider_id uuid references riders on delete set null,
  add constraint lowest_fits check (lowest >= 0 and lowest <= charge);
update delivery_areas a set rider_id = r.id from riders r where r.shop_id = a.shop_id and r.name = a.courier;
-- A place with no price yet goes to the owner as a question, unless they switch that off.
alter table shops add column ask_new_areas boolean not null default true;
alter table lessons add column place text;

/* ---------- where buyers pick up ---------- */
create table pickup_places (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  address text not null default '',
  created_at timestamptz not null default now()
);
create index on pickup_places (shop_id);

/* ---------- the chances to get delivery at the lowest price ---------- */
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
alter table orders
  -- This delivery went at the rider's lowest price, and used one chance. plan_id is set when a paid one was used.
  add column chance boolean not null default false,
  add column plan_id uuid references chance_plans on delete set null,
  -- What delivery cost without a chance.
  add column delivery_full int not null default 0;

/* ---------- what the rider has been told ---------- */
alter table orders
  add column rider_id uuid references riders on delete set null,
  add column rider_told_at timestamptz,
  add column rider_go_at timestamptz,
  add column rider_off_at timestamptz;
create index on orders (rider_id) where rider_id is not null and rider_off_at is null;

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
