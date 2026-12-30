-- A card that a buyer agreed to keep for next time. Bachs holds the card. We only keep how to ask for it, and how to name it.
create table saved_cards (
  -- One buyer with one shop. A yes to one shop never pays another.
  chat_id uuid primary key references chats on delete cascade,
  -- Whom to charge at Bachs. Every saved card gets a new one, so it can never mean any other card.
  customer_id text not null unique,
  brand text not null default '',
  last4 text not null default '' check (last4 ~ '^([0-9]{4})?$'),
  test boolean not null,
  -- How often in a row the bank has said no.
  declines int not null default 0,
  created_at timestamptz not null default now()
);
-- Two more ways to pay an order: a card page that keeps the card, and the kept card itself.
alter table checkouts drop constraint checkouts_way_check;
alter table checkouts add constraint checkouts_way_check check (way in ('page', 'transfer', 'save', 'card'));
alter table checkouts
  -- What the buyer was asked to say yes to: this order, this much, from this card.
  add column customer_id text,
  add column price int,
  -- The message that asked, and its number in the buyer's app. Only words written after it can be a yes to it.
  add column asked_id bigint,
  add column seen_id bigint,
  -- One yes, one charge. It is set once and never cleared.
  add column yes_at timestamptz,
  -- The kept card is out for this order: the bank said no, or they want to pay another way.
  add column over_at timestamptz,
  add constraint yes_to_what check (yes_at is null or (way = 'card' and customer_id is not null and price > 0));
