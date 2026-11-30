-- =====================================================================
-- মাইগ্রেশন ০০৩: সিস্টেম পরিচালনাকারী প্রতিষ্ঠানের প্রোফাইল (একটিমাত্র সারি)
-- চালু ডেটাবেসে Neon SQL Editor-এ একবার রান করুন। আবার রান করা নিরাপদ।
-- =====================================================================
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
