-- Plain Postgres, so it runs the same on Neon and on the built-in test database.
-- Money is in whole naira.

create table owners (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  created_at timestamptz not null default now()
);

create table login_codes (
  phone text primary key,
  code_hash text not null,
  tries int not null default 0,
  sent_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,
  owner_id uuid not null references owners on delete cascade,
  expires_at timestamptz not null
);

create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners on delete cascade,
  slug text not null unique,
  name text not null,
  line text not null default '',
  place text not null default '',
  sells text[] not null default '{}',
  colour text not null default 'red' check (colour in ('red', 'blue', 'pine', 'wine', 'ochre', 'ink')),
  voice text not null default 'friendly' check (voice in ('friendly', 'direct', 'polished')),
  chat_app text not null default 'wa' check (chat_app in ('wa', 'tg', 'ig', 'tt')),
  chat_handle text not null default '',
  bank_name text not null default '',
  bank_number text not null default '',
  bank_holder text not null default '',
  hold_money boolean not null default false,
  ahia_pays_courier boolean not null default true,
  refund_wrong_item text not null default 'refund' check (refund_wrong_item in ('refund', 'exchange')),
  elsewhere text not null default 'We do not deliver there yet.',
  setup_step int not null default 1,
  opened_at timestamptz,
  paused_at timestamptz,
  -- Set by Ahia, never by the seller.
  stopped_at timestamptz,
  checked_at timestamptz,
  ahia_holds_money boolean not null default false,
  created_at timestamptz not null default now()
);
create index on shops (owner_id);

create table items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  about text not null default '',
  price int not null check (price > 0),
  lowest int not null check (lowest > 0 and lowest <= price),
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on items (shop_id);

create table photos (
  item_id uuid primary key references items on delete cascade,
  type text not null,
  bytes bytea not null,
  changed_at timestamptz not null default now()
);

-- One row per size. An item without sizes has one row called 'one'.
create table stock (
  item_id uuid not null references items on delete cascade,
  size text not null default 'one',
  position int not null default 0,
  left_count int not null check (left_count >= 0),
  primary key (item_id, size)
);

create table delivery_areas (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  area text not null,
  courier text not null default '',
  charge int not null check (charge >= 0),
  created_at timestamptz not null default now()
);
create index on delivery_areas (shop_id);

-- What the agent has been taught, and what buyers asked that it did not know.
create table lessons (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  question text not null,
  answer text,
  times_asked int not null default 1,
  created_at timestamptz not null default now()
);
create index on lessons (shop_id);

create table chats (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  app text not null,
  app_user text not null,
  buyer text not null default '',
  taken_over boolean not null default false,
  changed_at timestamptz not null default now(),
  unique (shop_id, app, app_user)
);

create table messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references chats on delete cascade,
  who text not null check (who in ('buyer', 'agent', 'owner', 'event')),
  body text not null,
  at timestamptz not null default now()
);
create index on messages (chat_id, id);

create table orders (
  id uuid primary key default gen_random_uuid(),
  number int not null,
  shop_id uuid not null references shops on delete cascade,
  chat_id uuid references chats on delete set null,
  buyer text not null,
  phone text not null default '',
  area text not null default '',
  address text not null default '',
  courier text not null default '',
  gift boolean not null default false,
  goods_total int not null check (goods_total > 0),
  delivery int not null default 0 check (delivery >= 0),
  ahia_fee int not null,
  payment_charge int not null,
  status text not null check (status in ('waiting', 'paid', 'packed', 'on_the_way', 'delivered', 'refund_asked', 'refunded', 'cancelled')),
  refund_reason text not null default '',
  test boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (shop_id, number)
);
create index on orders (shop_id, created_at desc);

create table order_lines (
  order_id uuid not null references orders on delete cascade,
  item_id uuid not null references items,
  size text not null,
  name text not null,
  quantity int not null check (quantity > 0),
  price int not null check (price > 0),
  primary key (order_id, item_id, size)
);
