-- =====================================================================
-- মাইগ্রেশন ০০২: বইয়ের উৎপাদক (মালিক প্রকাশক)
-- আগে schema.sql রান করা থাকলে Neon SQL Editor-এ শুধু এই ফাইলটি একবার রান করুন।
-- আবার রান করা নিরাপদ।
-- =====================================================================

-- নতুন পার্টি ধরন: producer = উৎপাদক / মালিক প্রকাশক (যেমন আত-তুরাস ফাউন্ডেশন)
alter table parties drop constraint if exists parties_kind_check;
alter table parties add constraint parties_kind_check
  check (kind in ('producer','press','bookshop','distributor','individual','other'));

-- প্রতিটি বইয়ের মালিক উৎপাদক
alter table books add column if not exists producer_id int references parties(id);
create index if not exists books_producer_idx on books (producer_id);
