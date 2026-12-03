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
