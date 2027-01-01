-- The checkout page: the buyer chooses delivery or pickup there, and pays once.
alter table orders
  -- Opens the page of this one order. Long and random, because whoever has it can see the order.
  add column checkout_key text unique,
  -- When the buyer pressed Pay, so the choice is made. Empty while they are still choosing.
  add column decided_at timestamptz,
  -- Sent back at the door. 'buyer': they did not want it, so the rider keeps the delivery money. 'shop': it was the wrong thing.
  add column refused text check (refused in ('buyer', 'shop')),
  add column refused_at timestamptz;
