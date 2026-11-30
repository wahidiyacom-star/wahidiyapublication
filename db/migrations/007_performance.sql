-- =====================================================================
-- মাইগ্রেশন ০০৭: গতি বাড়ানো
--  ১) stock_levels: প্রতিটি বই × লোকেশনের মজুদ আগে থেকে হিসাব করে রাখা টেবিল।
--     আগে প্রতিবার সব চালান যোগ করে মজুদ বের হতো; এখন সরাসরি পড়া হয়।
--     চালান লেখা/এডিট/বাতিল/মোছার সময় শুধু সংশ্লিষ্ট সারিগুলো নতুন করে হিসাব হয়।
--  ২) খোঁজার জন্য trigram ইনডেক্স (নাম/লেখক/ISBN-এর যেকোনো অংশ দিয়ে দ্রুত খোঁজা)
--  ৩) তারিখ, ধরন ও পার্টি অনুযায়ী চালান খোঁজার ইনডেক্স
-- চালু ডেটাবেসে Neon SQL Editor-এ একবার রান করুন। আবার রান করা নিরাপদ।
-- =====================================================================

create table if not exists stock_levels (
  book_id     int not null references books(id) on delete cascade,
  location_id int not null references locations(id) on delete cascade,
  qty         int not null,
  primary key (book_id, location_id)
);
create index if not exists stock_levels_location_idx on stock_levels (location_id);

-- নির্দিষ্ট বই × লোকেশন জোড়ার মজুদ চালান থেকে নতুন করে হিসাব
create or replace function _recalc_stock(p_books int[], p_locs int[]) returns void
language sql as $$
  delete from stock_levels where (book_id, location_id) in (select * from unnest(p_books, p_locs));
  insert into stock_levels (book_id, location_id, qty)
  select m.book_id, m.location_id, sum(m.delta)::int
    from stock_moves m
   where (m.book_id, m.location_id) in (select * from unnest(p_books, p_locs))
   group by 1, 2
  having sum(m.delta) <> 0;
$$;

-- পুরো টেবিল একবার ভরাট (প্রথমবার, বা কখনো মেলাতে চাইলে: select _rebuild_stock();)
create or replace function _rebuild_stock() returns void
language sql as $$
  delete from stock_levels;
  insert into stock_levels (book_id, location_id, qty)
  select book_id, location_id, sum(delta)::int from stock_moves group by 1, 2 having sum(delta) <> 0;
$$;

-- স্টক যাচাইয়ের আগে সংশ্লিষ্ট সারিগুলো হালনাগাদ; চালান লেখা/এডিট/বাতিল/মোছা সবাই এটি ডাকে
create or replace function _check_stock(p_books int[], p_locs int[]) returns void
language plpgsql as $$
declare r record;
begin
  perform _recalc_stock(p_books, p_locs);
  for r in
    select b.title, lo.name as loc, s.qty
      from stock_levels s join books b on b.id = s.book_id join locations lo on lo.id = s.location_id
     where s.qty < 0 and (s.book_id, s.location_id) in (select * from unnest(p_books, p_locs))
     order by b.title limit 1
  loop
    raise exception 'USER:"%" — "%"-এ মজুদ যথেষ্ট নেই (% কপি কম পড়ছে)', r.title, r.loc, -r.qty;
  end loop;
end $$;

-- বাতিল চালান মুছলে স্টক বদলায় না, তবু টেবিল হালনাগাদ রাখতে delete_document-কে নতুন করে লেখা হলো
create or replace function delete_document(p_id int, p_user int, p_reason text) returns text
language plpgsql as $$
declare v_status text; v_no text; v_b int[]; v_l int[]; v_before jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));
  select status, doc_no into v_status, v_no from documents where id = p_id for update;
  if v_status is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:মোছার কারণ লিখুন'; end if;
  select books, locs into v_b, v_l from _doc_pairs(p_id);
  v_before := _doc_snapshot(p_id);
  delete from documents where id = p_id;
  perform _check_stock(v_b, v_l);
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'delete', p_id, v_no, trim(p_reason), v_before);
  return v_no;
end $$;

-- প্রথমবার ভরাট (টেবিল খালি থাকলে)
do $$ begin
  if not exists (select 1 from stock_levels) then perform _rebuild_stock(); end if;
end $$;

-- মজুদের ভিউ এখন আগে থেকে হিসাব করা টেবিল থেকে পড়ে
create or replace view stock_balance as
  select book_id, location_id, qty from stock_levels;

-- খোঁজার ইনডেক্স
create extension if not exists pg_trgm;
create index if not exists books_title_trgm   on books   using gin (title gin_trgm_ops);
create index if not exists books_author_trgm  on books   using gin (author gin_trgm_ops);
create index if not exists books_isbn_trgm    on books   using gin (isbn gin_trgm_ops);
create index if not exists parties_name_trgm  on parties using gin (name gin_trgm_ops);
create index if not exists documents_no_trgm  on documents using gin (doc_no gin_trgm_ops);

-- চালানের ইনডেক্স
create index if not exists documents_type_date_idx on documents (type, doc_date desc) where status = 'posted';
create index if not exists documents_from_idx on documents (from_location_id);
create index if not exists documents_to_idx   on documents (to_location_id);
create index if not exists lines_book_doc_idx on document_lines (book_id, document_id);

analyze;
