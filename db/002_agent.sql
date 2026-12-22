-- What the agent needs to sell by itself.
alter table shops add column pickup boolean not null default true;
alter table delivery_areas add column takes text not null default '';

alter table chats
  add column haggle jsonb not null default '{}',
  add column draft jsonb,
  -- The last message the agent has dealt with, and who is dealing with the rest right now.
  add column answered_id bigint not null default 0,
  add column busy_until timestamptz,
  add column stuck boolean not null default false;

alter table messages
  add column outside_id text,
  add column shown uuid[] not null default '{}',
  add column order_id uuid references orders on delete set null,
  add column failed boolean not null default false;
create unique index on messages (chat_id, outside_id);
update chats c set answered_id = coalesce((select max(id) from messages m where m.chat_id = c.id), 0);

-- An unpaid order keeps its goods aside until this time.
alter table orders add column hold_until timestamptz, add column note text not null default '';
create index on orders (hold_until) where status = 'waiting';

-- Buyers waiting for the answer to a question.
create table lesson_chats (
  lesson_id uuid not null references lessons on delete cascade,
  chat_id uuid not null references chats on delete cascade,
  primary key (lesson_id, chat_id)
);
-- Buyers who want a message when something comes in.
create table waits (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references chats on delete cascade,
  what text not null,
  item_id uuid references items on delete cascade,
  size text not null default '',
  unique (chat_id, what)
);
-- Things buyers asked for that the shop does not sell.
create table missed (
  shop_id uuid not null references shops on delete cascade,
  what text not null,
  times int not null default 1,
  primary key (shop_id, what)
);
-- Which shop a person is talking to in our one Telegram bot.
create table telegram_people (
  person text primary key,
  shop_id uuid not null references shops on delete cascade
);
