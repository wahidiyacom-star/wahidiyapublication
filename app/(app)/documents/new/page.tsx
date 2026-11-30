import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { isoDate } from "@/lib/format";
import { bookOptions, locationOptions, partyOptions } from "@/lib/queries";
import { DOC_TYPES, DOC_TYPE_KEYS, formatDocNo, isDocType, sp, type SearchParams } from "@/lib/constants";
import { DocumentForm } from "./DocumentForm";

export const metadata = { title: "নতুন চালান" };

const TONE_BG: Record<string, string> = {
  in: "var(--ok-soft)", out: "var(--info-soft)", ret: "var(--violet-soft)", move: "var(--brand-soft)", adj: "var(--neutral-soft)", gift: "var(--warn-soft)",
};
const TONE_FG: Record<string, string> = {
  in: "var(--ok)", out: "var(--info)", ret: "var(--violet)", move: "var(--brand-text)", adj: "var(--text-2)", gift: "var(--warn)",
};

export default async function NewDocument({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const raw = sp(s.type);
  const type = isDocType(raw) ? raw : "dispatch";
  const initialBook = Number(sp(s.book)) || null;
  const initialParty = Number(sp(s.party)) || 0;
  const year = Number(isoDate().slice(0, 4));
  const [books, locations, parties, stock, counter] = await Promise.all([
    bookOptions(), locationOptions(), partyOptions(),
    query<{ b: number; l: number; q: number }>(`select book_id as b, location_id as l, qty as q from stock_balance where qty <> 0`),
    query<{ last: number }>(`select last from doc_counters where type = $1 and yr = $2`, [type, year]),
  ]);
  // পরের চালান নম্বর (সেভ করার মুহূর্তে চূড়ান্ত হয়; একই সময়ে অন্য কেউ সেভ করলে পরের নম্বর পাবে)
  const nextNo = formatDocNo(type, year, (counter[0]?.last ?? 0) + 1);

  return (
    <>
      <PageHeader title="নতুন চালান" crumbs={[{ href: "/documents", label: "চালান ও লেনদেন" }]} />
      <nav className="type-picker" aria-label="চালানের ধরন">
        {DOC_TYPE_KEYS.map((k) => {
          const t = DOC_TYPES[k];
          return (
            <Link key={k} href={`/documents/new?type=${k}${initialBook ? `&book=${initialBook}` : ""}${initialParty ? `&party=${initialParty}` : ""}`} aria-current={k === type ? "page" : undefined}>
              <span className="ic" style={{ background: TONE_BG[t.tone], color: TONE_FG[t.tone] }}><Icon name={t.icon} size={16} /></span>
              <b>{t.label}</b>
              <span>{t.help}</span>
            </Link>
          );
        })}
      </nav>

      {locations.length === 0 || books.length === 0 ? (
        <section className="card">
          <Empty icon="alert" title="শুরু করার আগে কিছু তথ্য দরকার"
            action={<div className="actions" style={{ justifyContent: "center", marginTop: 14 }}>
              {locations.length === 0 && <Link className="btn btn-primary" href="/locations">লোকেশন যোগ করুন</Link>}
              {books.length === 0 && <Link className="btn btn-primary" href="/books/new">বই যোগ করুন</Link>}
            </div>}>
            চালান লিখতে অন্তত একটি লোকেশন (গুদাম) ও একটি বই লাগবে।
          </Empty>
        </section>
      ) : (
        <DocumentForm key={type} type={type} books={books} locations={locations} parties={parties}
          stock={stock} initialBook={initialBook} initialParty={initialParty} today={isoDate()} nextNo={nextNo} />
      )}
    </>
  );
}
