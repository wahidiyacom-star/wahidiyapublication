import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { addExpenseCategory, renameExpenseCategory, toggleExpenseCategory } from "@/lib/actions/expenses";
import { requireAdmin } from "@/lib/auth";
import { expenseCategories } from "@/lib/expenses";
import { CategoryAddForm, CategoryRenameForm } from "./CategoryForms";

export const metadata = { title: "খরচের খাত" };

export default async function ExpenseCategories() {
  await requireAdmin();
  const cats = await expenseCategories(true);
  return (
    <>
      <PageHeader title="খরচের খাত" sub="নতুন খাত যোগ, নাম বদল, বা বন্ধ করা। খাত মোছা যায় না, যাতে পুরনো খরচের হিসাব ঠিক থাকে।"
        crumbs={[{ href: "/expenses", label: "খরচ" }]} />
      <section className="card" style={{ maxWidth: 760 }}>
        <div className="card-body">
          <CategoryAddForm action={addExpenseCategory} />
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>খাতের নাম</th><th className="num">খরচ</th><th>অবস্থা</th><th /></tr></thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.id} style={c.active ? undefined : { opacity: 0.6 }}>
                  <td className="full"><CategoryRenameForm action={renameExpenseCategory.bind(null, c.id)} name={c.name} /></td>
                  <td className="num">{c.used > 0 ? <Link className="link" href={`/expenses?cat=${c.id}&from=2000-01-01`}>{c.used}টি</Link> : "—"}</td>
                  <td>{c.active ? <span className="badge tone-in">চালু</span> : <span className="badge">বন্ধ</span>}</td>
                  <td className="nowrap">
                    <form action={toggleExpenseCategory.bind(null, c.id, !c.active)}>
                      <button className="btn btn-sm" type="submit">{c.active ? "বন্ধ করুন" : "চালু করুন"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-foot"><p className="hint" style={{ margin: 0 }}>বন্ধ খাত নতুন খরচের ফর্মে দেখাবে না, তবে পুরনো খরচ ও রিপোর্টে থাকবে।</p></div>
      </section>
    </>
  );
}
