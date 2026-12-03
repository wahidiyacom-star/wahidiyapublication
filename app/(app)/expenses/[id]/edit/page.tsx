import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { deleteExpense, saveExpense } from "@/lib/actions/expenses";
import { requireAdmin } from "@/lib/auth";
import { expenseCategories, getExpense } from "@/lib/expenses";
import { date, dateTime, isoDate } from "@/lib/format";
import { DeleteExpenseForm, ExpenseForm } from "../../ExpenseForm";

export const metadata = { title: "খরচ এডিট" };

export default async function EditExpense({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [e, cats] = await Promise.all([getExpense(id), expenseCategories(true)]);
  if (!e) notFound();
  return (
    <>
      <PageHeader title={`খরচ এডিট · ${e.exp_no}`}
        sub={`${date(e.exp_date)} · লিখেছেন ${e.created_by_name ?? "—"}${e.updated_at ? ` · শেষ এডিট ${dateTime(e.updated_at)}` : ""}`}
        crumbs={[{ href: "/expenses", label: "খরচ" }]} />
      <ExpenseForm action={saveExpense.bind(null, id)} categories={cats} today={isoDate()} initial={e} />
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-body">
          <DeleteExpenseForm action={deleteExpense.bind(null, id)} no={e.exp_no} />
        </div>
      </section>
    </>
  );
}
