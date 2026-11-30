-- =====================================================================
-- মাইগ্রেশন ০০৪: চালানের প্রতিটি লাইনে আলাদা "বিক্রয় মূল্য"
-- চালু ডেটাবেসে Neon SQL Editor-এ পুরো ফাইলটি একবার রান করুন। আবার রান করা নিরাপদ।
-- আগের চালানগুলোর বিক্রয় মূল্য মুদ্রিত মূল্য ও ছাড় থেকে হিসাব করে বসানো হবে।
-- =====================================================================
alter table document_lines add column if not exists sale_price numeric(12,2);
update document_lines set sale_price = round(unit_price * (1 - discount_pct / 100), 2) where sale_price is null;
alter table document_lines alter column sale_price set default 0;
alter table document_lines alter column sale_price set not null;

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

