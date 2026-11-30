-- =====================================================================
-- মাইগ্রেশন ০০৫: বইয়ের নির্ধারিত বিক্রয় রেট ও ছাড় %
-- চালু ডেটাবেসে Neon SQL Editor-এ একবার রান করুন। আবার রান করা নিরাপদ।
-- আগের বইগুলোর বিক্রয় রেট = মুদ্রিত মূল্য (ছাড় ০%) ধরে বসানো হবে।
-- =====================================================================
alter table books add column if not exists sale_discount numeric(5,2) not null default 0;
alter table books add column if not exists sale_rate numeric(12,2);
update books set sale_rate = round(mrp * (1 - sale_discount / 100), 2) where sale_rate is null;
alter table books alter column sale_rate set default 0;
alter table books alter column sale_rate set not null;
alter table books drop constraint if exists books_sale_discount_check;
alter table books add constraint books_sale_discount_check check (sale_discount between 0 and 100);
