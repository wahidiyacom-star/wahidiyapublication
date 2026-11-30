-- =====================================================================
-- মাইগ্রেশন ০০৯: পূর্ণাঙ্গ ইনভয়েস হিসাব — নগদ/বাকি, আদায় ও পরিশোধ, মওকুফ,
--               পার্টি লেজার, উপহার/সৌজন্য কপি, উৎপাদকের কনসাইনমেন্ট হিসাব,
--               চালানে চার্জ ও বিশেষ ছাড় আলাদা
-- চালু ডেটাবেসে Neon SQL Editor-এ পুরো ফাইলটি একবার রান করুন। আবার রান করা নিরাপদ।
--
-- হিসাবের নিয়ম (পার্টির ব্যালান্স: ধনাত্মক = পার্টি আমাদের কাছে ঋণী "পাওনা",
--                                    ঋণাত্মক = আমরা পার্টির কাছে ঋণী "দেনা"):
--   + বিক্রয় চালান (চার্জ/ছাড়সহ)            − ফেরত চালান
--   − প্রেস/অন্যদের কাছ থেকে কেনা (মুদ্রণ গ্রহণ)  (উৎপাদকের কাছ থেকে গ্রহণ = কনসাইনমেন্ট, হিসাবে যায় না)
--   − উৎপাদকের বই অন্যকে বিক্রি/উপহার দিলে গুদামজাত মূল্য (উৎপাদকের পাওনা); ফেরত এলে উল্টো
--   − আদায় ও মওকুফ (পার্টি দিলে)            + পরিশোধ ও মওকুফ (আমরা দিলে)
--   উৎপাদক নিজের বই নিলে শুধু স্টক কমে, টাকার হিসাব হয় না।
-- =====================================================================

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
language sql as $$
  select _insert_payment(p->>'direction', nullif(p->>'party_id','')::int, nullif(p->>'pay_date','')::date,
                         coalesce(nullif(p->>'amount','')::numeric, 0), coalesce(nullif(p->>'waiver','')::numeric, 0),
                         coalesce(nullif(p->>'method',''), 'cash'), p->>'reference', p->>'note',
                         nullif(p->>'document_id','')::int, p_user)
$$;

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
              where pm.document_id = t.id and pm.direction = case when t.type = 'dispatch' then 'in' else 'out' end), 0)), 0) as residual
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
  insert into document_lines (document_id, book_id, qty, unit_price, discount_pct, sale_price, producer_id, producer_rate)
  select v_id, x.book_id, x.qty, x.mrp,
         case when x.own or v_type = 'gift' then 100
              when x.sale_in is not null and x.mrp > 0 then least(greatest(round((1 - x.sale_in / x.mrp) * 100, 2), 0), 100)
              else round(x.disc, 2) end,
         case when x.own or v_type = 'gift' then 0
              else round(greatest(coalesce(x.sale_in, x.mrp * (1 - x.disc / 100)), 0), 2) end,
         case when x.consign then x.producer_id end,
         case when x.consign then _stock_price(x.book_id) end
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

  -- নতুন চালানের সাথে নগদ/আংশিক পরিশোধ
  v_pay := coalesce(nullif(p#>>'{payment,amount}','')::numeric, 0);
  if p_id is null and v_on_account and v_pay > 0 then
    v_dir := case when v_type = 'dispatch' then 'in' else 'out' end;  -- গ্রহণ/ফেরত = আমরা দিই
    perform _insert_payment(v_dir, v_party, v_date, v_pay, 0, coalesce(nullif(p#>>'{payment,method}',''), 'cash'),
                            p#>>'{payment,reference}', null, v_id, p_user);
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
  delete from payments where document_id = p_id;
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
  delete from payments where document_id = p_id;
  delete from documents where id = p_id;
  perform _check_stock(v_b, v_l);
  perform _recalc_party(v_parties);
  insert into audit_log (user_id, action, document_id, doc_no, reason, before)
  values (p_user, 'delete', p_id, v_no, trim(p_reason), v_before);
  return v_no;
end $$;

-- প্রথমবার সব পার্টির ব্যালান্স ভরাট
select _rebuild_party_balances();

analyze;
