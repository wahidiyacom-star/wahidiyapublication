import Link from "next/link";
import { Empty } from "@/components/ui";

export default function NotFound() {
  return <section className="card"><Empty icon="search" title="পাতাটি পাওয়া যায়নি" action={<Link className="btn btn-primary" href="/">ড্যাশবোর্ডে ফিরুন</Link>}>লিংকটি ভুল বা রেকর্ডটি মুছে ফেলা হয়েছে।</Empty></section>;
}
