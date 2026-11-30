-- =====================================================================
-- মাইগ্রেশন ০০৮: খুচরা/পাইকারী দর + চালানে অতিরিক্ত চার্জ
-- চালু ডেটাবেসে Neon SQL Editor-এ পুরো ফাইলটি একবার রান করুন। আবার রান করা নিরাপদ।
--  - books.sale_rate / sale_discount  = খুচরা দর ও খুচরা কমিশন % (আগের "বিক্রয় রেট")
--  - books.wholesale_rate / wholesale_discount = পাইকারী দর ও পাইকারী কমিশন %
--    (আগের বইগুলোর পাইকারী দর খুচরা দরের সমান ধরে বসানো হবে)
--  - document_charges: চালানের অতিরিক্ত চার্জ (কুরিয়ার, প্যাকিং ইত্যাদি; ঋণাত্মক হলে বাদ)
-- =====================================================================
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

