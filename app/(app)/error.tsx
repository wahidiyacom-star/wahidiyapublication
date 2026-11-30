"use client";

import { Empty } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="card">
      <Empty icon="alert" title="কিছু একটা ভুল হয়েছে" action={<button className="btn btn-primary" onClick={reset}>আবার চেষ্টা করুন</button>}>
        ডেটাবেসে সংযোগ বা সার্ভারে সমস্যা হতে পারে। কিছুক্ষণ পর আবার চেষ্টা করুন।
      </Empty>
    </section>
  );
}
