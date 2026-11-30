-- =====================================================================
-- মাইগ্রেশন ০০৬: অ্যাডমিনের জন্য চালান এডিট ও মোছা + অডিট লগ
-- চালু ডেটাবেসে Neon SQL Editor-এ পুরো ফাইলটি একবার রান করুন। আবার রান করা নিরাপদ।
--
-- নিয়ম: চালান লেখা, এডিট, বাতিল বা মোছা — যেকোনো কাজের পর যে বই/লোকেশনের
-- স্টক বদলায় তার কোনোটি ঋণাত্মক হলে পুরো কাজটি বাতিল হয় (কিছুই বদলায় না)।
-- এডিট ও মোছার আগের অবস্থা audit_log-এ জমা থাকে।
-- =====================================================================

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
