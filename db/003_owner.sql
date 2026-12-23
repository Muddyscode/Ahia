-- The owner's own chat with Ahia, for running every shop they have by message.
create table owner_chats (
  owner_id uuid primary key references owners on delete cascade,
  telegram text unique,
  -- A link that works once and connects their Telegram.
  link_hash text,
  link_until timestamptz,
  report_hour int not null default 21 check (report_hour between 0 and 23),
  reported_on date,
  -- Changes that wait for a YES, and the message that asked for it.
  pending jsonb,
  answered_id bigint not null default 0,
  busy_until timestamptz,
  created_at timestamptz not null default now()
);
create table owner_messages (
  id bigint generated always as identity primary key,
  owner_id uuid not null references owner_chats on delete cascade,
  who text not null check (who in ('owner', 'ahia')),
  body text not null,
  -- Written on the dashboard, so the answer stays there too.
  web boolean not null default false,
  outside_id text,
  failed boolean not null default false,
  at timestamptz not null default now(),
  unique (owner_id, outside_id)
);
create index on owner_messages (owner_id, id);
-- What the owner has been alerted about, so nothing is said twice.
create table owner_told (
  owner_id uuid not null references owner_chats on delete cascade,
  what text not null,
  primary key (owner_id, what)
);
alter table missed add column last_at timestamptz not null default now();

-- A buyer who was told the old price has to hear that it changed, wherever the owner changed it.
alter table items add column old_price int, add column price_changed_at timestamptz;
create function remember_price() returns trigger language plpgsql as $$
begin
  new.old_price := old.price;
  new.price_changed_at := now();
  return new;
end $$;
create trigger remember_price before update of price on items for each row when (old.price <> new.price) execute function remember_price();

-- How often Ahia has failed to answer in a row. It tries again by itself before it calls the owner.
alter table chats add column tries int not null default 0;
