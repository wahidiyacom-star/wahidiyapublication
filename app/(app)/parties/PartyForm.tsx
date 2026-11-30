import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/ui";
import { saveParty } from "@/lib/actions/masters";
import { PARTY_KINDS } from "@/lib/constants";

export function PartyForm({ party }: { party?: Record<string, any> }) {
  const p = party ?? { kind: "bookshop", default_discount: 0 };
  return (
    <ActionForm action={saveParty.bind(null, party ? Number(party.id) : null)}>
      <section className="card">
        <div className="card-body form-grid">
          <Field label="নাম" name="name" required col="col-8">
            <input className="input" id="name" name="name" defaultValue={p.name ?? ""} required autoFocus={!party} />
          </Field>
          <Field label="ধরন" name="kind" required col="col-4" hint="পরিবেশক/বইবিক্রেতা → পাইকারী দর; ব্যক্তি/পাঠক → খুচরা দর">
            <select className="select" id="kind" name="kind" defaultValue={p.kind}>
              {Object.entries(PARTY_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="ফোন" name="phone" col="col-4"><input className="input" id="phone" name="phone" type="tel" defaultValue={p.phone ?? ""} /></Field>
          <Field label="ইমেইল" name="email" col="col-4"><input className="input" id="email" name="email" type="email" defaultValue={p.email ?? ""} /></Field>
          <Field label="ডিফল্ট ছাড় %" name="default_discount" col="col-4" hint="সাধারণত ০ রাখুন। দিলে বইয়ের খুচরা/পাইকারী দরের বদলে এই ছাড় বসবে">
            <input className="input" id="default_discount" name="default_discount" type="number" min={0} max={100} step="0.5" defaultValue={p.default_discount ?? 0} />
          </Field>
          <Field label="ঠিকানা" name="address" col="col-12"><textarea className="textarea" id="address" name="address" rows={2} defaultValue={p.address ?? ""} /></Field>
          <Field label="নোট" name="note" col="col-12"><input className="input" id="note" name="note" defaultValue={p.note ?? ""} placeholder="যেমন: মাসিক হিসাব, কনসাইনমেন্টে নেন" /></Field>
        </div>
        <div className="card-foot form-actions">
          <Link className="btn btn-ghost" href={party ? `/parties/${party.id}` : "/parties"}>বাতিল</Link>
          <button className="btn btn-primary" type="submit">{party ? "সেভ করুন" : "পার্টি যোগ করুন"}</button>
        </div>
      </section>
    </ActionForm>
  );
}
