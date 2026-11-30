import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/ui";
import { saveBook } from "@/lib/actions/books";
import { PriceFields } from "./PriceFields";
import { BOOK_FORMATS } from "@/lib/constants";

type Book = Record<string, any>;

export function BookForm({ book, categories, producers }: { book?: Book; categories: string[]; producers: { id: number; name: string }[] }) {
  const b = book ?? {};
  const v = (k: string) => (b[k] ?? "") as string | number;
  return (
    <ActionForm action={saveBook.bind(null, book ? Number(book.id) : null)}>
      <div className="stack">
        <section className="card">
          <div className="card-head"><div><h2>বইয়ের পরিচয়</h2><p>ক্যাটালগ ও চালানে যেভাবে দেখাবে</p></div></div>
          <div className="card-body form-grid">
            <Field label="বইয়ের নাম" name="title" required col="col-8">
              <input className="input" id="title" name="title" defaultValue={v("title")} required autoFocus={!book} />
            </Field>
            <Field label="ISBN" name="isbn" col="col-4" hint="১০ বা ১৩ অঙ্ক, হাইফেন চলবে">
              <input className="input mono" id="isbn" name="isbn" defaultValue={v("isbn")} inputMode="numeric" />
            </Field>
            <Field label="উপশিরোনাম" name="subtitle" col="col-12">
              <input className="input" id="subtitle" name="subtitle" defaultValue={v("subtitle")} />
            </Field>
            <Field label="উৎপাদক / মালিক প্রকাশক" name="producer_id" col="col-12"
              hint="যে প্রতিষ্ঠান বইটি ছেপে আপনার গুদামে রেখেছে। এই উৎপাদক নিজে কপি নিলে চালানে দাম নিজে থেকে গুদামজাত মূল্যে বসবে।">
              <select className="select" id="producer_id" name="producer_id" defaultValue={String(b.producer_id ?? "")}>
                <option value="">— নিজস্ব প্রকাশনা / নির্ধারিত নয় —</option>
                {producers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {producers.length === 0 && <p className="hint">কোনো উৎপাদক নেই। <Link className="link" href="/parties/new">পার্টি যোগ করুন</Link>, ধরন: “উৎপাদক / মালিক প্রকাশক”।</p>}
            </Field>
            <Field label="লেখক" name="author" required>
              <input className="input" id="author" name="author" defaultValue={v("author")} required />
            </Field>
            <Field label="অনুবাদক / সম্পাদক" name="translator">
              <input className="input" id="translator" name="translator" defaultValue={v("translator")} />
            </Field>
            <Field label="ক্যাটাগরি" name="category" col="col-4" hint="যেমন উপন্যাস, কবিতা, শিশুতোষ">
              <input className="input" id="category" name="category" list="cats" defaultValue={v("category")} />
              <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="বাঁধাই" name="format" col="col-4">
              <select className="select" id="format" name="format" defaultValue={v("format") || BOOK_FORMATS[0]}>
                {BOOK_FORMATS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="সংস্করণ / মুদ্রণ" name="edition" col="col-4" hint="যেমন ২য় মুদ্রণ, ফেব্রুয়ারি ২০২৬">
              <input className="input" id="edition" name="edition" defaultValue={v("edition")} />
            </Field>
            <Field label="পৃষ্ঠা" name="pages" col="col-3">
              <input className="input" id="pages" name="pages" type="number" min={1} defaultValue={v("pages")} />
            </Field>
            <Field label="প্রকাশের সাল" name="pub_year" col="col-3">
              <input className="input" id="pub_year" name="pub_year" type="number" min={1800} max={2100} defaultValue={v("pub_year")} />
            </Field>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h2>দাম ও স্টক নিয়ম</h2><p>পার্টির ধরন দেখে চালানে খুচরা বা পাইকারী দর নিজে থেকে বসবে; প্রতিটি চালানে বদলানো যায়</p></div></div>
          <div className="card-body form-grid">
            <PriceFields mrp={String(v("mrp"))}
              retailDisc={String(b.sale_discount ?? "0")} retailRate={String(b.sale_rate ?? "")}
              wholesaleDisc={String(b.wholesale_discount ?? "0")} wholesaleRate={String(b.wholesale_rate ?? "")} />
            <Field label="গুদামজাত মূল্য / উৎপাদন খরচ ৳" name="cost" col="col-6" hint="উৎপাদক যে দামে গুদামে রেখেছেন; উৎপাদক নিজে নিলে এই দাম">
              <input className="input" id="cost" name="cost" type="number" min={0} step="0.01" defaultValue={v("cost")} />
            </Field>
            <Field label="রি-অর্ডার লেভেল (কপি)" name="reorder_level" col="col-6" hint="মোট স্টক এর নিচে নামলে সতর্কবার্তা">
              <input className="input" id="reorder_level" name="reorder_level" type="number" min={0} step={1} defaultValue={v("reorder_level") || 0} />
            </Field>
          </div>
          <div className="card-foot form-actions">
            <Link className="btn btn-ghost" href={book ? `/books/${book.id}` : "/books"}>বাতিল</Link>
            <button className="btn btn-primary" type="submit">{book ? "পরিবর্তন সেভ করুন" : "বই যোগ করুন"}</button>
          </div>
        </section>
      </div>
    </ActionForm>
  );
}
