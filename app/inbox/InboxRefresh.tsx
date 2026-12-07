"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncInboxIfStale, syncInboxNow } from "@/app/actions/inbox";

// Checks the mailbox when the page opens (if it hasn't in 5 minutes), plus a button.
export default function InboxRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    start(async () => {
      const r = await syncInboxIfStale();
      if (r.error) setError(r.error);
      if (r.ran) router.refresh();
    });
  }, [router]);

  return (
    <div className="flex items-center gap-3 text-xs text-zinc-500">
      <span>{pending ? "Checking mail and drafting replies…" : error ? <span className="text-amber-300">{error}</span> : "Up to date"}</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await syncInboxNow();
            if (r.error) setError(r.error);
            router.refresh();
          })
        }
        className="rounded-md border border-[#333] px-2 py-1 text-zinc-300 hover:text-white disabled:opacity-50"
      >
        Check mail
      </button>
    </div>
  );
}
