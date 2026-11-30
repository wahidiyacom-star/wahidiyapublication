-- =====================================================================
-- মাইগ্রেশন ০১০: উৎপাদন খরচ সংরক্ষণ (উপহার ও লাভের হিসাব) + লেখক/শুভাকাঙ্ক্ষী পার্টি
-- চালু ডেটাবেসে Neon SQL Editor-এ পুরো ফাইলটি একবার রান করুন। আবার রান করা নিরাপদ।
--
-- document_lines.unit_cost = সেই সময়ে বইটির প্রতি কপি উৎপাদন খরচ
--   (সর্বশেষ মুদ্রণ গ্রহণের দর; না থাকলে বইয়ের পাতায় লেখা উৎপাদন খরচ)।
--   চালান লেখার মুহূর্তে সংরক্ষিত হয়, তাই পরে নতুন মুদ্রণ অন্য দামে এলেও পুরনো হিসাব বদলায় না।
-- =====================================================================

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

analyze document_lines;
