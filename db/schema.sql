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
-- (_doc_snapshot: পরের অংশে নতুন সংস্করণ আছে)

-- চালান যে বই × লোকেশন জোড়াগুলোর স্টক ছোঁয়
create or replace function _doc_pairs(p_id int, out books int[], out locs int[])
language sql stable as $$
  select coalesce(array_agg(l.book_id), '{}'), coalesce(array_agg(x.loc), '{}')
    from documents d join document_lines l on l.document_id = d.id
    cross join lateral unnest(array[d.from_location_id, d.to_location_id]) as x(loc)
   where d.id = p_id and x.loc is not null
$$;

-- দেওয়া জোড়াগুলোর কোনোটির স্টক ঋণাত্মক হলে ত্রুটি
-- (_check_stock: পরের অংশে নতুন সংস্করণ আছে)

-- নতুন চালান লেখা (p_id = null) অথবা বিদ্যমান চালান এডিট (p_id = চালানের id)
-- (write_document: পরের অংশে নতুন সংস্করণ আছে)

-- (post_document: পরের অংশে নতুন সংস্করণ আছে)

-- (update_document: পরের অংশে নতুন সংস্করণ আছে)

-- বাতিল: চালান থাকে, স্টকে গোনা হয় না
-- (void_document: পরের অংশে নতুন সংস্করণ আছে)

-- স্থায়ীভাবে মোছা: আগের অবস্থা audit_log-এ থাকে
-- (delete_document: পরের অংশে নতুন সংস্করণ আছে)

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
-- (delete_document: পরের অংশে নতুন সংস্করণ আছে)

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

-- (_doc_snapshot: পরের অংশে নতুন সংস্করণ আছে)


-- (write_document: পরের অংশে নতুন সংস্করণ আছে)


-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০০৯: ইনভয়েস হিসাব, আদায়/পরিশোধ, লেজার, উপহার, কনসাইনমেন্ট
-- ---------------------------------------------------------------------
-- ১) চালানের ধরন: উপহার যোগ
alter table documents drop constraint if exists documents_type_check;
alter table documents add constraint documents_type_check
  check (type in ('receive','dispatch','return','transfer','adjust','gift'));
alter table documents add column if not exists on_account boolean;
update documents d set on_account = (d.type in ('dispatch','return','receive') and d.party_id is not null
        and not (d.type = 'receive' and exists (select 1 from parties p where p.id = d.party_id and p.kind = 'producer')))
 where on_account is null;
alter table documents alter column on_account set default true;
alter table documents alter column on_account set not null;

-- চালানের মোট (লাইন + চার্জ − ছাড়) সংরক্ষিত থাকে, যাতে হিসাব দ্রুত হয়
alter table documents add column if not exists total numeric(14,2) not null default 0;

-- ২) লাইনে উৎপাদকের কনসাইনমেন্ট দর
alter table document_lines add column if not exists producer_id int references parties(id);
alter table document_lines add column if not exists producer_rate numeric(12,2);
create index if not exists lines_producer_idx on document_lines (producer_id) where producer_id is not null;

-- ৩) চার্জ বনাম বিশেষ ছাড়
alter table document_charges add column if not exists kind text not null default 'charge';
update document_charges set kind = 'discount' where amount < 0 and kind = 'charge';
alter table document_charges drop constraint if exists document_charges_kind_check;
alter table document_charges add constraint document_charges_kind_check check (kind in ('charge','discount'));

update documents d set total =
  coalesce((select sum(l.qty * l.sale_price) from document_lines l where l.document_id = d.id), 0)
  + coalesce((select sum(c.amount) from document_charges c where c.document_id = d.id), 0);

-- ৪) আদায় (in: পার্টি আমাদের দিল) ও পরিশোধ (out: আমরা পার্টিকে দিলাম); waiver = মওকুফ
create table if not exists payments (
  id          serial primary key,
  pay_no      text not null unique,
  direction   text not null check (direction in ('in','out')),
  party_id    int not null references parties(id),
  pay_date    date not null default current_date,
  amount      numeric(12,2) not null default 0 check (amount >= 0),
  waiver      numeric(12,2) not null default 0 check (waiver >= 0),
  method      text not null default 'cash' check (method in ('cash','bkash','nagad','rocket','bank','cheque','other')),
  reference   text,
  note        text,
  document_id int references documents(id) on delete set null,
  created_by  int references users(id),
  created_at  timestamptz not null default now(),
  check (amount + waiver > 0)
);
-- চালানের সাথেই নেওয়া/দেওয়া টাকা (true) বনাম পরে আলাদা আদায় (false)
alter table payments add column if not exists with_doc boolean not null default false;
create index if not exists payments_party_idx on payments (party_id, pay_date);
create index if not exists payments_date_idx on payments (pay_date desc, id desc);
create index if not exists payments_doc_idx on payments (document_id) where document_id is not null;

alter table audit_log drop constraint if exists audit_log_action_check;
alter table audit_log add constraint audit_log_action_check check (action in ('update','delete','void','payment_delete'));

create index if not exists documents_party_type_idx on documents (party_id, type, doc_date desc, id desc) where status = 'posted';

-- নম্বর তৈরি (চালান ও রসিদ)
create or replace function _next_no(p_kind text, p_prefix text, p_date date) returns text
language plpgsql as $$
declare v_seq int;
begin
  insert into doc_counters (type, yr, last) values (p_kind, extract(year from p_date)::int, 1)
    on conflict (type, yr) do update set last = doc_counters.last + 1
    returning last into v_seq;
  return p_prefix || '-' || extract(year from p_date)::int || '-' || lpad(v_seq::text, 5, '0');
end $$;

-- গুদামজাত মূল্য: সর্বশেষ মুদ্রণ গ্রহণের দাম, না থাকলে বইয়ের উৎপাদন খরচ
create or replace function _stock_price(p_book int) returns numeric
language sql stable as $$
  select coalesce(
    (select l.unit_price from document_lines l join documents d on d.id = l.document_id
      where l.book_id = p_book and d.type = 'receive' and d.status = 'posted' and l.unit_price > 0
      order by d.doc_date desc, d.id desc limit 1),
    (select cost from books where id = p_book), 0)
$$;

-- আগের ডেটা: অন্যকে দেওয়া উৎপাদকের বইয়ে কনসাইনমেন্ট দর; উৎপাদকের নিজের নেওয়া বই মূল্যহীন
with sp as (
  select b.id as book_id, coalesce(lr.unit_price, b.cost) as price
    from books b
    left join (select distinct on (l.book_id) l.book_id, l.unit_price
                 from documents d join document_lines l on l.document_id = d.id
                where d.type = 'receive' and d.status = 'posted' and l.unit_price > 0
                order by l.book_id, d.doc_date desc, d.id desc) lr on lr.book_id = b.id
)
update document_lines l set producer_id = b.producer_id, producer_rate = sp.price
  from documents d, books b, sp
 where d.id = l.document_id and b.id = l.book_id and sp.book_id = b.id and l.producer_id is null
   and d.type in ('dispatch','return') and b.producer_id is not null and b.producer_id is distinct from d.party_id;
update document_lines l set sale_price = 0, discount_pct = 100
  from documents d, books b
 where d.id = l.document_id and b.id = l.book_id
   and d.type in ('dispatch','return') and b.producer_id is not null and b.producer_id = d.party_id and l.sale_price <> 0;

create or replace function _insert_payment(p_dir text, p_party int, p_date date, p_amount numeric, p_waiver numeric,
                                           p_method text, p_ref text, p_note text, p_doc int, p_user int) returns int
language plpgsql as $$
declare v_id int;
begin
  if p_dir not in ('in','out') then raise exception 'USER:আদায় না পরিশোধ, বেছে নিন'; end if;
  if p_party is null or not exists (select 1 from parties where id = p_party) then raise exception 'USER:পার্টি বেছে নিন'; end if;
  if coalesce(p_amount,0) < 0 or coalesce(p_waiver,0) < 0 then raise exception 'USER:পরিমাণ ঋণাত্মক হতে পারে না'; end if;
  if coalesce(p_amount,0) + coalesce(p_waiver,0) <= 0 then raise exception 'USER:টাকার পরিমাণ লিখুন'; end if;
  if p_method not in ('cash','bkash','nagad','rocket','bank','cheque','other') then raise exception 'USER:পরিশোধের মাধ্যম সঠিক নয়'; end if;
  insert into payments (pay_no, direction, party_id, pay_date, amount, waiver, method, reference, note, document_id, created_by)
  values (_next_no('payment_' || p_dir, case p_dir when 'in' then 'RCP' else 'PAY' end, coalesce(p_date, current_date)),
          p_dir, p_party, coalesce(p_date, current_date), round(coalesce(p_amount,0), 2), round(coalesce(p_waiver,0), 2),
          p_method, nullif(trim(p_ref),''), nullif(trim(p_note),''), p_doc, p_user)
  returning id into v_id;
  perform _recalc_party(array[p_party]);
  return v_id;
end $$;

-- আদায়/পরিশোধ ফর্ম থেকে
create or replace function post_payment(p jsonb, p_user int) returns int
language plpgsql as $$
declare v_doc int := nullif(p->>'document_id','')::int; v_ok boolean;
begin
  if v_doc is not null then
    select (d.status = 'posted' and d.party_id = nullif(p->>'party_id','')::int
            and d.type = case p->>'direction' when 'in' then 'dispatch' else 'receive' end)
      into v_ok from documents d where d.id = v_doc;
    if not coalesce(v_ok, false) then
      raise exception 'USER:বাছাই করা চালানটি এই পার্টির % নয়', case p->>'direction' when 'in' then 'বিক্রয় চালান' else 'গ্রহণ চালান' end;
    end if;
  end if;
  return _insert_payment(p->>'direction', nullif(p->>'party_id','')::int, nullif(p->>'pay_date','')::date,
                         coalesce(nullif(p->>'amount','')::numeric, 0), coalesce(nullif(p->>'waiver','')::numeric, 0),
                         coalesce(nullif(p->>'method',''), 'cash'), p->>'reference', p->>'note', v_doc, p_user);
end $$;

create or replace function delete_payment(p_id int, p_user int, p_reason text) returns text
language plpgsql as $$
declare v_row payments;
begin
  select * into v_row from payments where id = p_id for update;
  if v_row.id is null then raise exception 'USER:রসিদ পাওয়া যায়নি'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:মোছার কারণ লিখুন'; end if;
  delete from payments where id = p_id;
  perform _recalc_party(array[v_row.party_id]);
  insert into audit_log (user_id, action, doc_no, reason, before)
  values (p_user, 'payment_delete', v_row.pay_no, trim(p_reason), to_jsonb(v_row));
  return v_row.pay_no;
end $$;

-- স্টক নড়াচড়া: উপহারও বের হওয়া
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
   where d.status = 'posted' and d.type in ('dispatch','transfer','gift');

-- চালানের মোট (লাইন + চার্জ − ছাড়)
create or replace view doc_totals as
  select d.id, d.doc_no, d.party_id, d.type, d.doc_date, d.status, d.on_account, d.total
    from documents d;

-- উৎপাদকের কনসাইনমেন্ট পাওনা (চালানপ্রতি)
create or replace view consignment_moves as
  select l.producer_id as party_id, d.id as document_id, d.doc_no, d.doc_date, d.type,
         sum(case when d.type = 'return' then -1 else 1 end * l.qty * l.producer_rate)::numeric(14,2) as amount
    from document_lines l join documents d on d.id = l.document_id
   where d.status = 'posted' and l.producer_id is not null and d.type in ('dispatch','return','gift')
   group by l.producer_id, d.id;

-- পার্টির লেজার: amount ধনাত্মক = পার্টির কাছে পাওনা বাড়ল
create or replace view party_ledger as
  select t.party_id, t.doc_date as entry_date, 'document'::text as source, t.id as source_id, t.doc_no as ref_no, t.type as kind,
         case t.type when 'dispatch' then t.total else -t.total end as amount, t.id as sort_id
    from doc_totals t
   where t.status = 'posted' and t.on_account and t.party_id is not null and t.type in ('dispatch','return','receive') and t.total <> 0
  union all
  select c.party_id, c.doc_date, 'consignment', c.document_id, c.doc_no, c.type, -c.amount, c.document_id
    from consignment_moves c where c.amount <> 0
  union all
  select p.party_id, p.pay_date, 'payment', p.id, p.pay_no, p.direction,
         case p.direction when 'in' then -(p.amount + p.waiver) else (p.amount + p.waiver) end, 1000000000 + p.id
    from payments p;

-- পার্টির ব্যালান্স আগে থেকে হিসাব করে রাখা (চালান/আদায় লেখার সময় সংশ্লিষ্ট পার্টির জন্য হালনাগাদ)
create table if not exists party_balance_cache (
  party_id int primary key references parties(id) on delete cascade,
  balance  numeric(14,2) not null
);

create or replace function _party_ids_of_doc(p_id int) returns int[]
language sql stable as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select party_id as x from documents where id = p_id and party_id is not null
    union select producer_id from document_lines where document_id = p_id and producer_id is not null
    union select party_id from payments where document_id = p_id
  ) s
$$;

create or replace function _recalc_party(p_ids int[]) returns void
language sql as $$
  delete from party_balance_cache where party_id = any(p_ids);
  insert into party_balance_cache (party_id, balance)
  select party_id, sum(amount) from party_ledger where party_id = any(p_ids) group by party_id having sum(amount) <> 0;
$$;

create or replace function _rebuild_party_balances() returns void
language sql as $$
  delete from party_balance_cache;
  insert into party_balance_cache (party_id, balance)
  select party_id, sum(amount) from party_ledger group by party_id having sum(amount) <> 0;
$$;

create or replace view party_balances as
  select party_id, balance from party_balance_cache;

-- চালানের পরিশোধ অবস্থা:
--   ১) চালানের সাথে লেখা টাকা (নগদ/আংশিক) আগে সেই চালানেই বসে
--   ২) পার্টির বাকি বকেয়া সবচেয়ে নতুন চালানগুলোর ওপর থাকে — অর্থাৎ আলাদা আদায় আগে পুরনো বাকি শোধ করে (FIFO)
create or replace view invoice_status as
  with base as (
    select t.id, t.party_id, t.type, t.total, t.doc_date,
           greatest(t.total - least(t.total, coalesce((
             select sum(pm.amount + pm.waiver) from payments pm
              where pm.document_id = t.id and pm.party_id = t.party_id
                and pm.direction = case when t.type = 'dispatch' then 'in' else 'out' end), 0)), 0) as residual
      from doc_totals t
     where t.status = 'posted' and t.on_account and t.type in ('dispatch','receive') and t.total > 0
  ), inv as (
    select base.*, sum(residual) over (partition by party_id, type order by doc_date desc, id desc) - residual as newer
      from base
  )
  select inv.id, inv.party_id, inv.type, inv.total,
         least(inv.residual, greatest(0,
           case when inv.type = 'dispatch' then coalesce(b.balance, 0) else -coalesce(b.balance, 0) end - inv.newer))::numeric(14,2) as due
    from inv
    left join lateral (select pb.balance from party_balances pb where pb.party_id = inv.party_id) b on true;

create or replace function _doc_snapshot(p_id int) returns jsonb
language sql stable as $$
  select to_jsonb(d) || jsonb_build_object('lines', coalesce(
           (select jsonb_agg(to_jsonb(l) - 'document_id' order by l.id) from document_lines l where l.document_id = d.id),
           '[]'::jsonb))
         || jsonb_build_object('charges', coalesce(
           (select jsonb_agg(jsonb_build_object('label', c.label, 'amount', c.amount) order by c.id) from document_charges c where c.document_id = d.id),
           '[]'::jsonb))
         || jsonb_build_object('payments', coalesce(
           (select jsonb_agg(to_jsonb(pm) order by pm.id) from payments pm where pm.document_id = d.id),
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
  v_before jsonb; v_old record; v_kind text; v_on_account boolean; v_pay numeric; v_dir text;
  v_parties int[] := '{}';
  v_pid int; v_method text;
begin
  if v_type not in ('receive','dispatch','return','transfer','adjust','gift') then
    raise exception 'USER:অজানা লেনদেনের ধরন';
  end if;
  if coalesce(jsonb_typeof(p->'lines'),'') <> 'array' or jsonb_array_length(p->'lines') = 0 then
    raise exception 'USER:অন্তত একটি বই যোগ করুন';
  end if;
  if v_type in ('dispatch','transfer','gift') and v_from is null then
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
  if v_type not in ('dispatch','transfer','gift') then v_from := null; end if;
  if v_type in ('dispatch','gift') then v_to := null; end if;
  if v_type in ('transfer','adjust') then v_party := null; end if;
  if v_party is not null and not exists (select 1 from parties where id = v_party) then
    raise exception 'USER:পার্টি পাওয়া যায়নি';
  end if;
  select kind into v_kind from parties where id = v_party;
  -- পার্টির হিসাবে (পাওনা/দেনা) যাবে কি না: উৎপাদকের কাছ থেকে গ্রহণ কনসাইনমেন্ট, তাই যাবে না
  v_on_account := v_type in ('dispatch','return','receive') and v_party is not null
                  and not (v_type = 'receive' and v_kind = 'producer');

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
                when 'return' then 'RTN' when 'transfer' then 'TRF' when 'gift' then 'GFT' else 'ADJ' end;
    v_no := _next_no(v_type, v_prefix, v_date);
    insert into documents (doc_no, type, doc_date, from_location_id, to_location_id, party_id,
                           reference, note, created_by, on_account)
    values (v_no, v_type, v_date, v_from, v_to, v_party,
            nullif(trim(p->>'reference'),''), nullif(trim(p->>'note'),''), p_user, v_on_account)
    returning id into v_id;
  else
    select id, type, status into v_old from documents where id = p_id for update;
    if v_old.id is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
    if v_old.status = 'void' then raise exception 'USER:বাতিল চালান এডিট করা যায় না'; end if;
    if v_old.type <> v_type then raise exception 'USER:চালানের ধরন বদলানো যায় না'; end if;
    v_id := p_id;
    select books, locs into v_old_b, v_old_l from _doc_pairs(v_id);
    v_parties := _party_ids_of_doc(v_id);
    v_before := _doc_snapshot(v_id);
    update documents set doc_date = v_date, from_location_id = v_from, to_location_id = v_to, party_id = v_party,
           reference = nullif(trim(p->>'reference'),''), note = nullif(trim(p->>'note'),''),
           on_account = v_on_account, updated_at = now(), updated_by = p_user
     where id = v_id;
    delete from document_lines where document_id = v_id;
    delete from document_charges where document_id = v_id;
  end if;

  -- unit_price = মুদ্রিত মূল্য, discount_pct = ছাড় %, sale_price = বিক্রয় মূল্য (প্রতি কপি)
  -- উৎপাদক নিজের বই নিলে/ফেরত দিলে: মূল্য নেই (শুধু স্টক)।
  -- অন্যের হাতে উৎপাদকের বই গেলে (বিক্রয়/উপহার/ফেরত): producer_rate = গুদামজাত মূল্য (কনসাইনমেন্টে উৎপাদকের পাওনা)
  -- unit_cost = বইটির উৎপাদন খরচ (সর্বশেষ মুদ্রণ গ্রহণের দর) — উপহার ও লাভের হিসাবের জন্য সংরক্ষিত
  insert into document_lines (document_id, book_id, qty, unit_price, discount_pct, sale_price, producer_id, producer_rate, unit_cost)
  select v_id, x.book_id, x.qty, x.mrp,
         case when x.own or v_type = 'gift' then 100
              when x.sale_in is not null and x.mrp > 0 then least(greatest(round((1 - x.sale_in / x.mrp) * 100, 2), 0), 100)
              else round(x.disc, 2) end,
         case when x.own or v_type = 'gift' then 0
              else round(greatest(coalesce(x.sale_in, x.mrp * (1 - x.disc / 100)), 0), 2) end,
         case when x.consign then x.producer_id end,
         case when x.consign then _stock_price(x.book_id) end,
         case when v_type = 'receive' then x.mrp else _stock_price(x.book_id) end
    from (select (e->>'book_id')::int as book_id, (e->>'qty')::int as qty,
                 greatest(coalesce(nullif(e->>'unit_price','')::numeric, b.mrp), 0) as mrp,
                 least(greatest(coalesce(nullif(e->>'discount_pct','')::numeric, 0), 0), 100) as disc,
                 nullif(e->>'sale_price','')::numeric as sale_in,
                 b.producer_id,
                 (v_type in ('dispatch','return') and b.producer_id is not null and b.producer_id = v_party) as own,
                 (v_type in ('dispatch','return','gift') and b.producer_id is not null and b.producer_id is distinct from v_party) as consign
            from jsonb_array_elements(p->'lines') e join books b on b.id = (e->>'book_id')::int) x;

  -- অতিরিক্ত চার্জ (কুরিয়ার, প্যাকিং ইত্যাদি) — শুধু দামযুক্ত চালানে
  if v_type in ('receive','dispatch','return') and jsonb_typeof(p->'charges') = 'array' then
    for r in select trim(e->>'label') as label, nullif(e->>'amount','')::numeric as amount,
                    case when e->>'kind' = 'discount' then 'discount' else 'charge' end as kind
               from jsonb_array_elements(p->'charges') e loop
      if r.amount is null or r.amount = 0 then continue; end if;
      if coalesce(r.label,'') = '' then
        raise exception 'USER:%', case when r.kind = 'discount' then 'প্রতিটি ছাড়ের নাম লিখুন' else 'প্রতিটি চার্জের নাম লিখুন' end;
      end if;
      -- চার্জ যোগ হয় (+), বিশেষ ছাড় বাদ যায় (−)
      insert into document_charges (document_id, label, amount, kind)
      values (v_id, left(r.label, 80), round(abs(r.amount), 2) * case when r.kind = 'discount' then -1 else 1 end, r.kind);
    end loop;
  end if;

  update documents set total =
      coalesce((select sum(l.qty * l.sale_price) from document_lines l where l.document_id = v_id), 0)
    + coalesce((select sum(c.amount) from document_charges c where c.document_id = v_id), 0)
   where id = v_id;

  select books, locs into v_new_b, v_new_l from _doc_pairs(v_id);
  perform _check_stock(v_old_b || v_new_b, v_old_l || v_new_l);

  perform _recalc_party(v_parties || _party_ids_of_doc(v_id));

  -- চালানের সাথে নগদ/আংশিক পরিশোধ
  v_pay := coalesce(nullif(p#>>'{payment,amount}','')::numeric, 0);
  v_dir := case when v_type = 'dispatch' then 'in' else 'out' end;  -- গ্রহণ/ফেরত = আমরা দিই
  if p_id is null then
    if v_on_account and v_pay > 0 then
      v_pid := _insert_payment(v_dir, v_party, v_date, v_pay, 0, coalesce(nullif(p#>>'{payment,method}',''), 'cash'),
                               p#>>'{payment,reference}', null, v_id, p_user);
      update payments set with_doc = true where id = v_pid;
    end if;
  else
    -- এডিট: চালানের সাথে লেখা পরিশোধ সবসময় চালানের পার্টি অনুসরণ করে
    if v_party is not null then
      update payments set party_id = v_party where document_id = v_id and with_doc and party_id <> v_party;
    end if;
    -- ওয়েবের এডিট ফর্ম payment_sync=true পাঠায়: তখন চালানের সাথে পাওয়া/দেওয়া টাকাও হালনাগাদ হয়
    if coalesce((p->>'payment_sync')::boolean, false) then
      if v_pay < 0 then raise exception 'USER:পরিশোধের পরিমাণ ঋণাত্মক হতে পারে না'; end if;
      if not v_on_account or v_pay = 0 then
        delete from payments where document_id = v_id and with_doc;
      else
        v_method := coalesce(nullif(p#>>'{payment,method}',''), 'cash');
        if v_method not in ('cash','bkash','nagad','rocket','bank','cheque','other') then
          raise exception 'USER:পরিশোধের মাধ্যম সঠিক নয়';
        end if;
        select id into v_pid from payments where document_id = v_id and with_doc order by id limit 1;
        if v_pid is null then
          v_pid := _insert_payment(v_dir, v_party, v_date, v_pay, 0, v_method, p#>>'{payment,reference}', null, v_id, p_user);
          update payments set with_doc = true where id = v_pid;
        else
          -- রশিদ নম্বর একই থাকে; শুধু টাকা, মাধ্যম, তারিখ ও পার্টি বদলায়
          update payments set amount = round(v_pay, 2), method = v_method, pay_date = v_date,
                              party_id = v_party, direction = v_dir
           where id = v_pid;
          delete from payments where document_id = v_id and with_doc and id <> v_pid;
        end if;
      end if;
    end if;
    perform _recalc_party(v_parties || _party_ids_of_doc(v_id));
  end if;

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

-- বাতিল: চালানের সাথে লেখা পরিশোধও মুছে যায় (আগের অবস্থা অডিট লগে)
create or replace function void_document(p_id int, p_user int, p_reason text) returns void
language plpgsql as $$
declare v_status text; v_b int[]; v_l int[]; v_before jsonb; v_parties int[];
begin
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));
  select status into v_status from documents where id = p_id for update;
  if v_status is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
  if v_status = 'void' then raise exception 'USER:এটি আগেই বাতিল করা হয়েছে'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:বাতিলের কারণ লিখুন'; end if;
  select books, locs into v_b, v_l from _doc_pairs(p_id);
  v_parties := _party_ids_of_doc(p_id);
  v_before := _doc_snapshot(p_id);
  update documents set status = 'void', voided_by = p_user, voided_at = now(), void_reason = trim(p_reason)
   where id = p_id;
  delete from payments where document_id = p_id and with_doc;
  update payments set document_id = null where document_id = p_id;
  perform _check_stock(v_b, v_l);
  perform _recalc_party(v_parties);
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'void', p_id, v_before->>'doc_no', trim(p_reason), v_before);
end $$;

create or replace function delete_document(p_id int, p_user int, p_reason text) returns text
language plpgsql as $$
declare v_status text; v_no text; v_b int[]; v_l int[]; v_before jsonb; v_parties int[];
begin
  perform pg_advisory_xact_lock(hashtext('boighor-stock'));
  select status, doc_no into v_status, v_no from documents where id = p_id for update;
  if v_status is null then raise exception 'USER:চালান পাওয়া যায়নি'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:মোছার কারণ লিখুন'; end if;
  select books, locs into v_b, v_l from _doc_pairs(p_id);
  v_parties := _party_ids_of_doc(p_id);
  v_before := _doc_snapshot(p_id);
  delete from payments where document_id = p_id and with_doc;
  update payments set document_id = null where document_id = p_id;
  delete from documents where id = p_id;
  perform _check_stock(v_b, v_l);
  perform _recalc_party(v_parties);
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'delete', p_id, v_no, trim(p_reason), v_before);
  return v_no;
end $$;

analyze;

select _rebuild_party_balances();

-- ---------------------------------------------------------------------
-- মাইগ্রেশন ০১০: উৎপাদন খরচ সংরক্ষণ + লেখক/শুভাকাঙ্ক্ষী
-- ---------------------------------------------------------------------
alter table parties drop constraint if exists parties_kind_check;
alter table parties add constraint parties_kind_check
  check (kind in ('producer','press','bookshop','distributor','individual','author','wellwisher','other'));

alter table document_lines add column if not exists unit_cost numeric(12,2);

-- আগের লাইন: মুদ্রণ গ্রহণে দর নিজেই খরচ; বাকিগুলোতে সেই তারিখ পর্যন্ত সর্বশেষ মুদ্রণ গ্রহণের দর
update document_lines l set unit_cost = l.unit_price
  from documents d where d.id = l.document_id and d.type = 'receive' and l.unit_cost is null;
create temp table _rcv as
  select l.book_id, d.doc_date, d.id as doc_id, l.unit_price
    from document_lines l join documents d on d.id = l.document_id
   where d.type = 'receive' and d.status = 'posted' and l.unit_price > 0;
create index on _rcv (book_id, doc_date desc, doc_id desc);
analyze _rcv;
update document_lines l set unit_cost = coalesce(
    (select r.unit_price from _rcv r
      where r.book_id = l.book_id and (r.doc_date, r.doc_id) <= (d.doc_date, d.id)
      order by r.doc_date desc, r.doc_id desc limit 1), b.cost)
  from documents d, books b
 where d.id = l.document_id and b.id = l.book_id and d.type <> 'receive' and l.unit_cost is null;
drop table _rcv;



-- =====================================================================
-- ০১২: খরচ (Expenses) — বিভিন্ন খাতে খরচ লেখা
-- Neon → SQL Editor-এ পুরোটা একবার রান করুন। (আগের কোনো তথ্য বদলায় না; দুবার চালালেও সমস্যা নেই)
--
-- • expense_categories: খরচের খাত (অফিস ভাড়া, বেতন, কুরিয়ার …) — নতুন খাত যোগ/নাম বদল/বন্ধ করা যায়
-- • expenses: প্রতিটি খরচ, নম্বর EXP-2026-00001 নিজে থেকে
-- • বইয়ের মুদ্রণ খরচ "মুদ্রণ গ্রহণ" চালানে থাকে, এখানে নয় — এখানে চলমান খরচ

create table if not exists expense_categories (
  id         serial primary key,
  name       text not null,
  sort       int  not null default 100,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists expense_categories_name_uq on expense_categories (lower(trim(name)));

insert into expense_categories (name, sort) values
  ('অফিস ভাড়া', 10), ('বেতন ও ভাতা', 20), ('বিদ্যুৎ, পানি ও গ্যাস', 30), ('মোবাইল ও ইন্টারনেট', 40),
  ('পরিবহন ও কুরিয়ার', 50), ('প্যাকেজিং', 60), ('বিজ্ঞাপন ও প্রচার', 70), ('বইমেলা ও স্টল', 80),
  ('ডিজাইন ও সম্পাদনা', 90), ('স্টেশনারি', 100), ('আপ্যায়ন', 110), ('মেরামত ও রক্ষণাবেক্ষণ', 120),
  ('ব্যাংক ও বিকাশ চার্জ', 130), ('অন্যান্য', 999)
on conflict do nothing;

create table if not exists expenses (
  id          serial primary key,
  exp_no      text not null unique,
  exp_date    date not null default current_date,
  category_id int  not null references expense_categories(id),
  amount      numeric(14,2) not null check (amount > 0),
  method      text not null default 'cash'
              check (method in ('cash','bkash','nagad','rocket','bank','cheque','other')),
  paid_to     text,
  reference   text,
  note        text,
  created_by  int references users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  int references users(id) on delete set null,
  updated_at  timestamptz
);
create index if not exists expenses_date_idx on expenses (exp_date desc, id desc);
create index if not exists expenses_cat_idx  on expenses (category_id, exp_date);

-- মুছে ফেলা খরচের রেকর্ড (কে, কখন, কেন, আগে কী ছিল)
create table if not exists expense_audit (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  user_id    int references users(id) on delete set null,
  action     text not null check (action in ('update','delete')),
  expense_id int,
  exp_no     text,
  reason     text,
  before     jsonb,
  after      jsonb
);

create or replace function _expense_snapshot(p_id int) returns jsonb
language sql stable as $$
  select to_jsonb(x) from (
    select e.exp_no, e.exp_date, e.category_id, c.name as category, e.amount, e.method, e.paid_to, e.reference, e.note
      from expenses e join expense_categories c on c.id = e.category_id where e.id = p_id
  ) x
$$;

-- খরচ লেখা (p_id null = নতুন, নইলে হালনাগাদ)। p: {exp_date, category_id, amount, method, paid_to, reference, note}
create or replace function save_expense(p jsonb, p_user int, p_id int default null) returns int
language plpgsql as $$
declare
  v_date   date    := coalesce(nullif(p->>'exp_date','')::date, (now() at time zone 'Asia/Dhaka')::date);
  v_cat    int     := nullif(p->>'category_id','')::int;
  v_amount numeric := coalesce(nullif(p->>'amount','')::numeric, 0);
  v_method text    := coalesce(nullif(p->>'method',''), 'cash');
  v_id     int;
  v_before jsonb;
begin
  if v_cat is null or not exists (select 1 from expense_categories where id = v_cat) then
    raise exception 'USER:খরচের খাত বেছে নিন';
  end if;
  if v_amount <= 0 then raise exception 'USER:খরচের পরিমাণ লিখুন'; end if;
  if v_method not in ('cash','bkash','nagad','rocket','bank','cheque','other') then
    raise exception 'USER:পরিশোধের মাধ্যম সঠিক নয়';
  end if;
  if v_date > (now() at time zone 'Asia/Dhaka')::date + 1 then
    raise exception 'USER:ভবিষ্যতের তারিখে খরচ লেখা যাবে না';
  end if;

  if p_id is null then
    insert into expenses (exp_no, exp_date, category_id, amount, method, paid_to, reference, note, created_by)
    values (_next_no('expense', 'EXP', v_date), v_date, v_cat, round(v_amount, 2), v_method,
            nullif(trim(p->>'paid_to'),''), nullif(trim(p->>'reference'),''), nullif(trim(p->>'note'),''), p_user)
    returning id into v_id;
  else
    v_before := _expense_snapshot(p_id);
    if v_before is null then raise exception 'USER:খরচ পাওয়া যায়নি'; end if;
    update expenses set exp_date = v_date, category_id = v_cat, amount = round(v_amount, 2), method = v_method,
                        paid_to = nullif(trim(p->>'paid_to'),''), reference = nullif(trim(p->>'reference'),''),
                        note = nullif(trim(p->>'note'),''), updated_by = p_user, updated_at = now()
     where id = p_id;
    v_id := p_id;
    insert into expense_audit (user_id, action, expense_id, exp_no, before, after)
    values (p_user, 'update', p_id, v_before->>'exp_no', v_before, _expense_snapshot(p_id));
  end if;
  return v_id;
end $$;

create or replace function delete_expense(p_id int, p_user int, p_reason text) returns text
language plpgsql as $$
declare v_before jsonb;
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'USER:মোছার কারণ লিখুন'; end if;
  v_before := _expense_snapshot(p_id);
  if v_before is null then raise exception 'USER:খরচ পাওয়া যায়নি'; end if;
  delete from expenses where id = p_id;
  insert into expense_audit (user_id, action, expense_id, exp_no, reason, before)
  values (p_user, 'delete', p_id, v_before->>'exp_no', trim(p_reason), v_before);
  return v_before->>'exp_no';
end $$;


-- =====================================================================
-- ০১৩: ব্যবহারকারী মোছা
-- Neon → SQL Editor-এ একবার রান করুন। (আগের কোনো তথ্য বদলায় না; দুবার চালালেও সমস্যা নেই)
--
-- যাঁর নামে কোনো চালান/আদায়/খরচ/লগ নেই — তাঁকে সম্পূর্ণ মুছে ফেলা হয়।
-- যাঁর নামে রেকর্ড আছে — তালিকা থেকে সরে যান, লগইন চিরতরে বন্ধ, ইমেইল আবার ব্যবহারযোগ্য হয়;
-- কিন্তু পুরনো চালানে "কে লিখেছেন" ঠিক থাকে (deleted_at দিয়ে চিহ্নিত)।

alter table users add column if not exists deleted_at timestamptz;
