-- What the buyer paid in all, in naira: the price and Bachs' charge. This is what goes back if they paid twice.
alter table checkouts add column amount int;
-- The buyer pays Bachs' charge on a transfer, so an order costs the seller none unless Bachs says so.
alter table orders alter column payment_charge set default 0;
