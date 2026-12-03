import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { saveExpense } from "@/lib/actions/expenses";
import { requireUser } from "@/lib/auth";
import { sp, type SearchParams } from "@/lib/constants";
import { expenseCategories } from "@/lib/expenses";
import { isoDate } from "@/lib/format";
import { ExpenseForm } from "../ExpenseForm";

export const metadata = { title: "নতুন খরচ" };

export default async function NewExpense({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const cats = await expenseCategories(false);
  const saved = sp(s.saved);
  const d = sp(s.date);
  return (
    <>
      <PageHeader title="নতুন খরচ" sub="খাত বেছে টাকা লিখুন — নম্বর (EXP-…) নিজে থেকে বসবে"
        crumbs={[{ href: "/expenses", label: "খরচ" }]} />
      {saved && <div className="alert alert-ok"><Icon name="check" size={17} /><span>খরচ <b className="mono">{saved}</b> সেভ হয়েছে — পরেরটি লিখুন।</span></div>}
      <ExpenseForm action={saveExpense.bind(null, null)} categories={cats} today={isoDate()}
        defaultCat={Number(sp(s.cat)) || undefined} defaultDate={/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined} />
    </>
  );
}
