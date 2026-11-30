import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { producerOptions } from "@/lib/queries";
import { BookForm } from "../BookForm";

export const metadata = { title: "নতুন বই" };

export default async function NewBook() {
  await requireUser();
  const cats = await query<{ category: string }>(`select distinct category from books where category is not null order by 1`);
  return (
    <>
      <PageHeader title="নতুন বই যোগ করুন" crumbs={[{ href: "/books", label: "বই ও স্টক" }]} />
      <div style={{ maxWidth: 920 }}><BookForm categories={cats.map((c) => c.category)} producers={await producerOptions()} /></div>
    </>
  );
}
