-- =====================================================================
-- বইঘর — প্রকাশনী স্টক ম্যানেজমেন্ট : ডেটাবেস স্কিমা (PostgreSQL / Neon)
-- Neon কনসোলের SQL Editor-এ পুরো ফাইলটি একবার রান করুন।
-- ফাইলটি আবার রান করা নিরাপদ (idempotent): টেবিল থাকলে নতুন করে বানায় না।
-- =====================================================================

create table if not exists users (
  id            serial primary key,
  name          text not null,
  email         text not null unique,
  password_hash text not null,
  role          text not null default 'staff' check (role in ('admin','staff')),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id    int not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists books (
  id            serial primary key,
  title         text not null,
  subtitle      text,
  author        text not null,
  translator    text,
  isbn          text unique,
  edition       text,
  category      text,
  format        text not null default 'হার্ডকভার',
  pages         int check (pages is null or pages > 0),
  pub_year      int,
  mrp           numeric(12,2) not null default 0 check (mrp >= 0),
  cost          numeric(12,2) not null default 0 check (cost >= 0),
  reorder_level int not null default 0 check (reorder_level >= 0),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists books_title_idx on books (lower(title));
create index if not exists books_author_idx on books (lower(author));

create table if not exists locations (
  id      serial primary key,
  name    text not null unique,
  kind    text not null default 'warehouse' check (kind in ('warehouse','showroom','fair','other')),
  address text,
  active  boolean not null default true
);

create table if not exists parties (
  id               serial primary key,
  name             text not null,
  kind             text not null default 'bookshop' check (kind in ('press','bookshop','distributor','individual','other')),
  phone            text,
  email            text,
  address          text,
  default_discount numeric(5,2) not null default 0 check (default_discount between 0 and 100),
  note             text,
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

-- চালান / ডকুমেন্ট (একটি ডকুমেন্টে অনেকগুলো বই থাকতে পারে)
--  receive  : প্রেস/বাইন্ডার থেকে মুদ্রিত কপি গ্রহণ       (to_location)
--  dispatch : বইবিক্রেতা/পরিবেশক/পাঠকের কাছে বিক্রয়-প্রেরণ  (from_location)
--  return   : বিক্রেতার ফেরত                                 (to_location)
--  transfer : এক লোকেশন থেকে অন্য লোকেশনে                     (from → to)
--  adjust   : গণনা/নষ্ট/হারানো সমন্বয়, পরিমাণ +/−              (to_location)
create table if not exists documents (
  id               serial primary key,
  doc_no           text not null unique,
  type             text not null check (type in ('receive','dispatch','return','transfer','adjust')),
  doc_date         date not null default current_date,
  from_location_id int references locations(id),
  to_location_id   int references locations(id),
  party_id         int references parties(id),
  reference        text,
  note             text,
  status           text not null default 'posted' check (status in ('posted','void')),
  created_by       int references users(id),
  created_at       timestamptz not null default now(),
  voided_by        int references users(id),
  voided_at        timestamptz,
  void_reason      text
);
create index if not exists documents_date_idx on documents (doc_date desc, id desc);
create index if not exists documents_party_idx on documents (party_id);

create table if not exists document_lines (
  id           serial primary key,
  document_id  int not null references documents(id) on delete cascade,
  book_id      int not null references books(id),
  qty          int not null check (qty <> 0),
  unit_price   numeric(12,2) not null default 0 check (unit_price >= 0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  sale_price   numeric(12,2) not null default 0 check (sale_price >= 0)   -- প্রতি কপি বিক্রয় মূল্য (ছাড়ের পর)
);
create index if not exists lines_doc_idx on document_lines (document_id);
create index if not exists lines_book_idx on document_lines (book_id);

create table if not exists doc_counters (
  type text not null,
  yr   int  not null,
  last int  not null default 0,
  primary key (type, yr)
);

-- প্রতিটি স্টক নড়াচড়া (শুধু posted ডকুমেন্ট)
create or replace view stock_moves as
  select d.id as document_id, d.doc_no, d.doc_date, d.type, d.party_id,
         l.book_id, d.to_location_id as location_id, l.qty as delta,
         l.unit_price, l.discount_pct
    from documents d join document_lines l on l.document_id = d.id
   where d.status = 'posted' and d.type in ('receive','return','transfer','adjust')
  union all
  select d.id, d.doc_no, d.doc_date, d.type, d.party_id,
         l.book_id, d.from_location_id, -l.qty,
         l.unit_price, l.discount_pct
    from documents d join document_lines l on l.document_id = d.id
   where d.status = 'posted' and d.type in ('dispatch','transfer');

create or replace view stock_balance as
  select book_id, location_id, sum(delta)::int as qty
    from stock_moves
   group by book_id, location_id;

-- চালান লেখা / এডিট / বাতিল / মোছার ফাংশনগুলো নিচে মাইগ্রেশন ০০৬ অংশে আছে।

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০২: বইয়ের উৎপাদক (মালিক প্রকাশক)
-- ---------------------------------------------------------------------
alter table parties drop constraint if exists parties_kind_check;
alter table parties add constraint parties_kind_check
  check (kind in ('producer','press','bookshop','distributor','individual','other'));

-- প্রতিটি বইয়ের মালিক উৎপাদক
alter table books add column if not exists producer_id int references parties(id);
create index if not exists books_producer_idx on books (producer_id);

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৩: প্রতিষ্ঠানের প্রোফাইল
-- ---------------------------------------------------------------------
create table if not exists org_profile (
  id            int primary key default 1 check (id = 1),
  name          text not null default '',
  name_en       text,
  tagline       text,
  address       text,
  phone         text,
  email         text,
  website       text,
  trade_license text,
  bin           text,
  logo          text,          -- data:image/...;base64 (সর্বোচ্চ ~৩০০KB)
  invoice_note  text,          -- চালানের নিচে ছাপা হবে
  updated_at    timestamptz not null default now(),
  updated_by    int references users(id)
);
insert into org_profile (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৪: লাইনে আলাদা বিক্রয় মূল্য (sale_price)
-- ---------------------------------------------------------------------
alter table document_lines add column if not exists sale_price numeric(12,2);
update document_lines set sale_price = round(unit_price * (1 - discount_pct / 100), 2) where sale_price is null;
alter table document_lines alter column sale_price set default 0;
alter table document_lines alter column sale_price set not null;

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৫: বইয়ের নির্ধারিত বিক্রয় রেট ও ছাড় %
-- ---------------------------------------------------------------------
alter table books add column if not exists sale_discount numeric(5,2) not null default 0;
alter table books add column if not exists sale_rate numeric(12,2);
update books set sale_rate = round(mrp * (1 - sale_discount / 100), 2) where sale_rate is null;
alter table books alter column sale_rate set default 0;
alter table books alter column sale_rate set not null;
alter table books drop constraint if exists books_sale_discount_check;
alter table books add constraint books_sale_discount_check check (sale_discount between 0 and 100);

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৬: চালান এডিট ও মোছা + অডিট লগ
-- ---------------------------------------------------------------------
alter table documents add column if not exists updated_at timestamptz;
alter table documents add column if not exists updated_by int references users(id);

create table if not exists audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  user_id     int references users(id) on delete set null,
  action      text not null check (action in ('update','delete','void')),
  document_id int,
  doc_no      text,
  reason      text,
  before      jsonb,
  after       jsonb
);
create index if not exists audit_log_at_idx on audit_log (at desc);

-- চালানের পুরো ছবি (হেডার + লাইন) JSON হিসেবে
create or replace function _doc_snapshot(p_id int) returns jsonb
language sql stable as $$
  select to_jsonb(d) || jsonb_build_object('lines', coalesce(
           (select jsonb_agg(to_jsonb(l) - 'document_id' order by l.id) from document_lines l where l.document_id = d.id),
           '[]'::jsonb))
    from documents d where d.id = p_id
$$;

-- চালান যে বই × লোকেশন জোড়াগুলোর স্টক ছোঁয়
create or replace function _doc_pairs(p_id int, out books int[], out locs int[])
language sql stable as $$
  select coalesce(array_agg(l.book_id), '{}'), coalesce(array_agg(x.loc), '{}')
    from documents d join document_lines l on l.document_id = d.id
    cross join lateral unnest(array[d.from_location_id, d.to_location_id]) as x(loc)
   where d.id = p_id and x.loc is not null
$$;

-- দেওয়া জোড়াগুলোর কোনোটির স্টক ঋণাত্মক হলে ত্রুটি
create or replace function _check_stock(p_books int[], p_locs int[]) returns void
language plpgsql as $$
declare r record;
begin
  for r in
    select b.title, lo.name as loc, s.qty
      from stock_balance s join books b on b.id = s.book_id join locations lo on lo.id = s.location_id
     where s.qty < 0 and (s.book_id, s.location_id) in (select * from unnest(p_books, p_locs))
     order by b.title limit 1
  loop
    raise exception 'USER:"%" — "%"-এ মজুদ যথেষ্ট নেই (% কপি কম পড়ছে)', r.title, r.loc, -r.qty;
  end loop;
end $$;

-- নতুন চালান লেখা (p_id = null) অথবা বিদ্যমান চালান এডিট (p_id = চালানের id)
create or replace function write_document(p jsonb, p_user int, p_id int default null) returns int
language plpgsql as $$
declare
  v_type text := p->>'type';
  v_date date := coalesce(nullif(p->>'doc_date','')::date, current_date);
  v_from int  := nullif(p->>'from_location_id','')::int;
  v_to   int  := nullif(p->>'to_location_id','')::int;
  v_party int := nullif(p->>'party_id','')::int;
  v_id int; v_no text; v_seq int; v_prefix text; r record;
  v_old_b int[] := '{}'; v_old_l int[] := '{}'; v_new_b int[]; v_new_l int[];
  v_before jsonb; v_old record;
begin
  if v_type not in ('receive','dispatch','return','transfer','adjust') then
    raise exception 'USER:অজানা লেনদেনের ধরন';
  end if;
  if coalesce(jsonb_typeof(p->'lines'),'') <> 'array' or jsonb_array_length(p->'lines') = 0 then
    raise exception 'USER:অন্তত একটি বই যোগ করুন';
  end if;
  if v_type in ('dispatch','transfer') and v_from is null then
    raise exception 'USER:যে লোকেশন থেকে যাবে তা বেছে নিন';
  end if;
  if v_type in ('receive','return','transfer','adjust') and v_to is null then
    raise exception 'USER:লোকেশন বেছে নিন';
  end if;
  if v_type = 'transfer' and v_from = v_to then
    raise exception 'USER:একই লোকেশনে ট্রান্সফার করা যায় না';
  end if;
  if v_type in ('receive','dispatch','return') and v_party is null then
    raise exception 'USER:পার্টি বেছে নিন';
  end if;
  if v_type not in ('dispatch','transfer') then v_from := null; end if;
  if v_type = 'dispatch' then v_to := null; end if;
  if v_type in ('transfer','adjust') then v_party := null; end if;

  for r in select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty
             from jsonb_array_elements(p->'lines') e loop
    if r.book_id is null or not exists (select 1 from books where id = r.book_id) then
      raise exception 'USER:একটি লাইনে বই নেই';
    end if;
    if r.qty is null or r.qty = 0 or (v_type <> 'adjust' and r.qty < 0) then
      raise exception 'USER:প্রতিটি লাইনে সঠিক পরিমাণ লিখুন';
    end if;
  end loop;

  -- একসাথে দুটি কাজ যেন একই স্টক দুবার খরচ না করে
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));

  if p_id is null then
    v_prefix := case v_type when 'receive' then 'RCV' when 'dispatch' then 'INV'
                when 'return' then 'RTN' when 'transfer' then 'TRF' else 'ADJ' end;
    insert into doc_counters (type, yr, last) values (v_type, extract(year from v_date)::int, 1)
      on conflict (type, yr) do update set last = doc_counters.last + 1
      returning last into v_seq;
    v_no := v_prefix || '-' || extract(year from v_date)::int || '-' || lpad(v_seq::text, 5, '0');
    insert into documents (doc_no, type, doc_date, from_location_id, to_location_id, party_id,
                           reference, note, created_by)
    values (v_no, v_type, v_date, v_from, v_to, v_party,
            nullif(trim(p->>'reference'),''), nullif(trim(p->>'note'),''), p_user)
    returning id into v_id;
  else
    select id, type, status into v_old from documents where id = p_id for update;
    if v_old.id is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
    if v_old.status = 'void' then raise exception 'USER:বাতিল চালান এডিট করা যায় না'; end if;
    if v_old.type <> v_type then raise exception 'USER:চালানের ধরন বদলানো যায় না'; end if;
    v_id := p_id;
    select books, locs into v_old_b, v_old_l from _doc_pairs(v_id);
    v_before := _doc_snapshot(v_id);
    update documents set doc_date = v_date, from_location_id = v_from, to_location_id = v_to, party_id = v_party,
           reference = nullif(trim(p->>'reference'),''), note = nullif(trim(p->>'note'),''),
           updated_at = now(), updated_by = p_user
     where id = v_id;
    delete from document_lines where document_id = v_id;
  end if;

  -- unit_price = মুদ্রিত মূল্য, discount_pct = ছাড় %, sale_price = বিক্রয় মূল্য (প্রতি কপি)
  insert into document_lines (document_id, book_id, qty, unit_price, discount_pct, sale_price)
  select v_id, x.book_id, x.qty, x.mrp, round(x.disc, 2),
         round(greatest(coalesce(x.sale_in, x.mrp * (1 - x.disc / 100)), 0), 2)
    from (select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty,
                 greatest(coalesce(nullif(e->>'unit_price','')::numeric, 0), 0) as mrp,
                 least(greatest(coalesce(nullif(e->>'discount_pct','')::numeric, 0), 0), 100) as disc,
                 nullif(e->>'sale_price','')::numeric as sale_in
            from jsonb_array_elements(p->'lines') e) x;

  select books, locs into v_new_b, v_new_l from _doc_pairs(v_id);
  perform _check_stock(v_old_b || v_new_b, v_old_l || v_new_l);

  if p_id is not null then
    insert into audit_log (user_id, action, document_id, doc_no, before, after)
    select p_user, 'update', v_id, doc_no, v_before, _doc_snapshot(v_id) from documents where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function post_document(p jsonb, p_user int) returns int
language sql as $$ select write_document(p, p_user, null) $$;

create or replace function update_document(p_id int, p jsonb, p_user int) returns int
language sql as $$ select write_document(p, p_user, p_id) $$;

-- বাতিল: চালান থাকে, স্টকে গোনা হয় না
create or replace function void_document(p_id int, p_user int, p_reason text) returns void
language plpgsql as $$
declare v_status text; v_b int[]; v_l int[]; v_before jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));
  select status into v_status from documents where id = p_id for update;
  if v_status is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
  if v_status = 'void' then raise exception 'USER:এটি আগেই বাতিল করা হয়েছে'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:বাতিলের কারণ লিখুন'; end if;
  select books, locs into v_b, v_l from _doc_pairs(p_id);
  v_before := _doc_snapshot(p_id);
  update documents set status = 'void', voided_by = p_user, voided_at = now(), void_reason = trim(p_reason)
   where id = p_id;
  perform _check_stock(v_b, v_l);
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'void', p_id, v_before->>'doc_no', trim(p_reason), v_before);
end $$;

-- স্থায়ীভাবে মোছা: আগের অবস্থা audit_log-এ থাকে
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
  delete from documents where id = p_id;   -- লাইনগুলো cascade-এ মুছে যায়
  if v_status = 'posted' then perform _check_stock(v_b, v_l); end if;
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'delete', p_id, v_no, trim(p_reason), v_before);
  return v_no;
end $$;

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৭: গতি (আগে থেকে হিসাব করা মজুদ, ইনডেক্স)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৮: খুচরা/পাইকারী দর + অতিরিক্ত চার্জ
-- ---------------------------------------------------------------------
alter table books add column if not exists wholesale_discount numeric(5,2) not null default 0;
alter table books add column if not exists wholesale_rate numeric(12,2);
update books set wholesale_rate = sale_rate, wholesale_discount = sale_discount where wholesale_rate is null;
alter table books alter column wholesale_rate set default 0;
alter table books alter column wholesale_rate set not null;

create table if not exists document_charges (
  id          serial primary key,
  document_id int not null references documents(id) on delete cascade,
  label       text not null,
  amount      numeric(12,2) not null
);
create index if not exists document_charges_doc_idx on document_charges (document_id);

create or replace function _doc_snapshot(p_id int) returns jsonb
language sql stable as $$
  select to_jsonb(d) || jsonb_build_object('lines', coalesce(
           (select jsonb_agg(to_jsonb(l) - 'document_id' order by l.id) from document_lines l where l.document_id = d.id),
           '[]'::jsonb))
         || jsonb_build_object('charges', coalesce(
           (select jsonb_agg(jsonb_build_object('label', c.label, 'amount', c.amount) order by c.id) from document_charges c where c.document_id = d.id),
           '[]'::jsonb))
    from documents d where d.id = p_id
$$;


create or replace function write_document(p jsonb, p_user int, p_id int default null) returns int
language plpgsql as $$
declare
  v_type text := p->>'type';
  v_date date := coalesce(nullif(p->>'doc_date','')::date, current_date);
  v_from int  := nullif(p->>'from_location_id','')::int;
  v_to   int  := nullif(p->>'to_location_id','')::int;
  v_party int := nullif(p->>'party_id','')::int;
  v_id int; v_no text; v_seq int; v_prefix text; r record;
  v_old_b int[] := '{}'; v_old_l int[] := '{}'; v_new_b int[]; v_new_l int[];
  v_before jsonb; v_old record;
begin
  if v_type not in ('receive','dispatch','return','transfer','adjust') then
    raise exception 'USER:অজানা লেনদেনের ধরন';
  end if;
  if coalesce(jsonb_typeof(p->'lines'),'') <> 'array' or jsonb_array_length(p->'lines') = 0 then
    raise exception 'USER:অন্তত একটি বই যোগ করুন';
  end if;
  if v_type in ('dispatch','transfer') and v_from is null then
    raise exception 'USER:যে লোকেশন থেকে যাবে তা বেছে নিন';
  end if;
  if v_type in ('receive','return','transfer','adjust') and v_to is null then
    raise exception 'USER:লোকেশন বেছে নিন';
  end if;
  if v_type = 'transfer' and v_from = v_to then
    raise exception 'USER:একই লোকেশনে ট্রান্সফার করা যায় না';
  end if;
  if v_type in ('receive','dispatch','return') and v_party is null then
    raise exception 'USER:পার্টি বেছে নিন';
  end if;
  if v_type not in ('dispatch','transfer') then v_from := null; end if;
  if v_type = 'dispatch' then v_to := null; end if;
  if v_type in ('transfer','adjust') then v_party := null; end if;

  for r in select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty
             from jsonb_array_elements(p->'lines') e loop
    if r.book_id is null or not exists (select 1 from books where id = r.book_id) then
      raise exception 'USER:একটি লাইনে বই নেই';
    end if;
    if r.qty is null or r.qty = 0 or (v_type <> 'adjust' and r.qty < 0) then
      raise exception 'USER:প্রতিটি লাইনে সঠিক পরিমাণ লিখুন';
    end if;
  end loop;

  -- একসাথে দুটি কাজ যেন একই স্টক দুবার খরচ না করে
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));

  if p_id is null then
    v_prefix := case v_type when 'receive' then 'RCV' when 'dispatch' then 'INV'
                when 'return' then 'RTN' when 'transfer' then 'TRF' else 'ADJ' end;
    insert into doc_counters (type, yr, last) values (v_type, extract(year from v_date)::int, 1)
      on conflict (type, yr) do update set last = doc_counters.last + 1
      returning last into v_seq;
    v_no := v_prefix || '-' || extract(year from v_date)::int || '-' || lpad(v_seq::text, 5, '0');
    insert into documents (doc_no, type, doc_date, from_location_id, to_location_id, party_id,
                           reference, note, created_by)
    values (v_no, v_type, v_date, v_from, v_to, v_party,
            nullif(trim(p->>'reference'),''), nullif(trim(p->>'note'),''), p_user)
    returning id into v_id;
  else
    select id, type, status into v_old from documents where id = p_id for update;
    if v_old.id is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
    if v_old.status = 'void' then raise exception 'USER:বাতিল চালান এডিট করা যায় না'; end if;
    if v_old.type <> v_type then raise exception 'USER:চালানের ধরন বদলানো যায় না'; end if;
    v_id := p_id;
    select books, locs into v_old_b, v_old_l from _doc_pairs(v_id);
    v_before := _doc_snapshot(v_id);
    update documents set doc_date = v_date, from_location_id = v_from, to_location_id = v_to, party_id = v_party,
           reference = nullif(trim(p->>'reference'),''), note = nullif(trim(p->>'note'),''),
           updated_at = now(), updated_by = p_user
     where id = v_id;
    delete from document_lines where document_id = v_id;
    delete from document_charges where document_id = v_id;
  end if;

  -- unit_price = মুদ্রিত মূল্য, discount_pct = ছাড় %, sale_price = বিক্রয় মূল্য (প্রতি কপি)
  insert into document_lines (document_id, book_id, qty, unit_price, discount_pct, sale_price)
  select v_id, x.book_id, x.qty, x.mrp, round(x.disc, 2),
         round(greatest(coalesce(x.sale_in, x.mrp * (1 - x.disc / 100)), 0), 2)
    from (select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty,
                 greatest(coalesce(nullif(e->>'unit_price','')::numeric, 0), 0) as mrp,
                 least(greatest(coalesce(nullif(e->>'discount_pct','')::numeric, 0), 0), 100) as disc,
                 nullif(e->>'sale_price','')::numeric as sale_in
            from jsonb_array_elements(p->'lines') e) x;

  -- অতিরিক্ত চার্জ (কুরিয়ার, প্যাকিং ইত্যাদি) — শুধু দামযুক্ত চালানে
  if v_type in ('receive','dispatch','return') and jsonb_typeof(p->'charges') = 'array' then
    for r in select trim(e->>'label') as label, nullif(e->>'amount','')::numeric as amount
               from jsonb_array_elements(p->'charges') e loop
      if r.amount is null or r.amount = 0 then continue; end if;
      if coalesce(r.label,'') = '' then raise exception 'USER:প্রতিটি চার্জের নাম লিখুন'; end if;
      insert into document_charges (document_id, label, amount) values (v_id, left(r.label, 80), round(r.amount, 2));
    end loop;
  end if;

  select books, locs into v_new_b, v_new_l from _doc_pairs(v_id);
  perform _check_stock(v_old_b || v_new_b, v_old_l || v_new_l);

  if p_id is not null then
    insert into audit_log (user_id, action, document_id, doc_no, before, after)
    select p_user, 'update', v_id, doc_no, v_before, _doc_snapshot(v_id) from documents where id = v_id;
  end if;
  return v_id;
end $$;

