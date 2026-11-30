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

-- ---------------------------------------------------------------------
-- ডকুমেন্ট পোস্ট করা: যাচাই + স্টক চেক + নম্বর তৈরি, সব এক ট্রানজ্যাকশনে।
-- p = {"type","doc_date","from_location_id","to_location_id","party_id",
--      "reference","note","lines":[{"book_id","qty","unit_price","discount_pct","sale_price"}]}
-- ত্রুটির বার্তা 'USER:' দিয়ে শুরু হয় — অ্যাপ সেটি সরাসরি দেখায়।
-- ---------------------------------------------------------------------
create or replace function post_document(p jsonb, p_user int) returns int
language plpgsql as $$
declare
  v_type text := p->>'type';
  v_date date := coalesce(nullif(p->>'doc_date','')::date, current_date);
  v_from int  := nullif(p->>'from_location_id','')::int;
  v_to   int  := nullif(p->>'to_location_id','')::int;
  v_party int := nullif(p->>'party_id','')::int;
  v_id int; v_no text; v_seq int; v_prefix text; r record;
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

  -- লাইন যাচাই
  for r in select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty
             from jsonb_array_elements(p->'lines') e loop
    if r.book_id is null or not exists (select 1 from books where id = r.book_id) then
      raise exception 'USER:একটি লাইনে বই নেই';
    end if;
    if r.qty is null or r.qty = 0 or (v_type <> 'adjust' and r.qty < 0) then
      raise exception 'USER:প্রতিটি লাইনে সঠিক পরিমাণ লিখুন';
    end if;
  end loop;

  -- একসাথে দুটি চালান যেন একই স্টক দুবার খরচ না করে
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));

  -- বের হওয়া স্টক যথেষ্ট আছে কি না
  for r in
    with need as (
      select (e->>'book_id')::int as book_id,
             sum(case when v_type = 'adjust' then -(e->>'qty')::int else (e->>'qty')::int end) as out_qty
        from jsonb_array_elements(p->'lines') e
       group by 1
    )
    select b.title, n.out_qty, coalesce(s.qty,0) as have
      from need n join books b on b.id = n.book_id
      left join stock_balance s on s.book_id = n.book_id
             and s.location_id = case when v_type = 'adjust' then v_to else v_from end
     where n.out_qty > 0 and v_type in ('dispatch','transfer','adjust')
       and n.out_qty > coalesce(s.qty,0)
  loop
    raise exception 'USER:"%" — মজুদ আছে %, চাওয়া হয়েছে %', r.title, r.have, r.out_qty;
  end loop;

  v_prefix := case v_type when 'receive' then 'RCV' when 'dispatch' then 'INV'
              when 'return' then 'RTN' when 'transfer' then 'TRF' else 'ADJ' end;
  insert into doc_counters (type, yr, last) values (v_type, extract(year from v_date)::int, 1)
    on conflict (type, yr) do update set last = doc_counters.last + 1
    returning last into v_seq;
  v_no := v_prefix || '-' || extract(year from v_date)::int || '-' || lpad(v_seq::text, 5, '0');

  insert into documents (doc_no, type, doc_date, from_location_id, to_location_id, party_id,
                         reference, note, created_by)
  values (v_no, v_type, v_date, v_from, v_to,
          case when v_type in ('transfer','adjust') then null else v_party end,
          nullif(trim(p->>'reference'),''), nullif(trim(p->>'note'),''), p_user)
  returning id into v_id;

  -- unit_price = মুদ্রিত মূল্য, discount_pct = ছাড় %, sale_price = বিক্রয় মূল্য (প্রতি কপি)।
  -- sale_price দেওয়া থাকলে সেটাই চূড়ান্ত; না থাকলে মুদ্রিত মূল্য থেকে ছাড় বাদে হিসাব।
  insert into document_lines (document_id, book_id, qty, unit_price, discount_pct, sale_price)
  select v_id, x.book_id, x.qty, x.mrp, round(x.disc, 2),
         round(greatest(coalesce(x.sale_in, x.mrp * (1 - x.disc / 100)), 0), 2)
    from (select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty,
                 greatest(coalesce(nullif(e->>'unit_price','')::numeric, 0), 0) as mrp,
                 least(greatest(coalesce(nullif(e->>'discount_pct','')::numeric, 0), 0), 100) as disc,
                 nullif(e->>'sale_price','')::numeric as sale_in
            from jsonb_array_elements(p->'lines') e) x;

  return v_id;
end $$;

-- ডকুমেন্ট বাতিল: মুছে না ফেলে 'void' করা হয়, যাতে অডিট ট্রেইল থাকে।
create or replace function void_document(p_id int, p_user int, p_reason text) returns void
language plpgsql as $$
declare r record; v_status text;
begin
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));
  select status into v_status from documents where id = p_id for update;
  if v_status is null then raise exception 'USER:ডকুমেন্ট পাওয়া যায়নি'; end if;
  if v_status = 'void' then raise exception 'USER:এটি আগেই বাতিল করা হয়েছে'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:বাতিলের কারণ লিখুন'; end if;

  -- যে স্টক এই ডকুমেন্ট যোগ করেছিল, তা সরালে কোথাও ঋণাত্মক হবে কি না
  for r in
    with eff as (
      select book_id, location_id, sum(delta) as delta
        from stock_moves where document_id = p_id group by 1,2
    )
    select b.title, l.name as loc, coalesce(s.qty,0) as have, e.delta
      from eff e join books b on b.id = e.book_id
      join locations l on l.id = e.location_id
      left join stock_balance s on s.book_id = e.book_id and s.location_id = e.location_id
     where e.delta > 0 and coalesce(s.qty,0) - e.delta < 0
  loop
    raise exception 'USER:বাতিল করা যাবে না: "%" — "%"-এ এখন মাত্র % কপি আছে', r.title, r.loc, r.have;
  end loop;

  update documents set status = 'void', voided_by = p_user, voided_at = now(),
         void_reason = trim(p_reason)
   where id = p_id;
end $$;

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
