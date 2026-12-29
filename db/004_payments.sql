-- The Bachs payment page of an order. One each, so nobody can pay for the same order on two pages.
create table checkouts (
  order_id uuid primary key references orders on delete cascade,
  -- How long the page stays open. Kept, because asking Bachs again must repeat the same words.
  minutes int not null check (minutes between 1 and 1440),
  outside_id text unique,
  url text,
  payment_id text,
  paid_at timestamptz,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on checkouts (checked_at) where paid_at is null;
