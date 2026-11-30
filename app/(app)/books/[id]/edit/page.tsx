import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { producerOptions } from "@/lib/queries";
import { BookForm } from "../../BookForm";

export const metadata = { title: "বই এডিট" };

export default async function EditBook({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [book, cats] = await Promise.all([
    one(`select *, mrp::float8 as mrp, cost::float8 as cost, sale_rate::float8 as sale_rate, sale_discount::float8 as sale_discount,
                  wholesale_rate::float8 as wholesale_rate, wholesale_discount::float8 as wholesale_discount
           from books where id = $1`, [id]),
    query<{ category: string }>(`select distinct category from books where category is not null order by 1`),
  ]);
  if (!book) notFound();
  return (
    <>
      <PageHeader title="বইয়ের তথ্য এডিট" crumbs={[{ href: "/books", label: "বই ও স্টক" }, { href: `/books/${id}`, label: book.title }]} />
      <div style={{ maxWidth: 920 }}><BookForm book={book} categories={cats.map((c) => c.category)} producers={await producerOptions()} /></div>
    </>
  );
}
