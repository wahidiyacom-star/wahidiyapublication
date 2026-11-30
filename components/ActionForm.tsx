"use client";

import { useActionState, startTransition, type ReactNode, type FormEvent } from "react";
import type { FormState } from "@/lib/constants";
import { Icon } from "./Icon";

/**
 * সার্ভার অ্যাকশন চালানো ফর্ম। ভুল হলে বার্তা দেখায়, আর ইনপুটের লেখা মুছে যায় না।
 * সফল হলে অ্যাকশন নিজেই redirect করে অথবা {ok} বার্তা ফেরত দেয়।
 */
export function ActionForm({
  action, children, className, resetOnOk = false,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, run, pending] = useActionState(action, {});

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      await run(data);
      if (resetOnOk) form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className={className} noValidate={false}>
      {state.error && (
        <div className="alert alert-error" role="alert"><Icon name="alert" size={17} /><span>{state.error}</span></div>
      )}
      {state.ok && !pending && (
        <div className="alert alert-ok" role="status"><Icon name="check" size={17} /><span>{state.ok}</span></div>
      )}
      <fieldset disabled={pending}>{children}</fieldset>
    </form>
  );
}
