-- An order can now be paid in two ways at once: into a bank account made for it, or on a page at Bachs.
alter table checkouts drop constraint checkouts_pkey;
alter table checkouts add column way text not null default 'page' check (way in ('page', 'transfer'));
alter table checkouts add primary key (order_id, way);
-- Where to transfer to: the bank, the number and the name on it.
alter table checkouts add column bank jsonb;
-- How it was paid, in Bachs' words, such as NGN_OPAY.
alter table checkouts add column method text;
-- The order was paid already when this money came in. refund_id is empty when Bachs cannot send it back by itself.
alter table checkouts add column twice boolean not null default false;
alter table checkouts add column refund_id text;
