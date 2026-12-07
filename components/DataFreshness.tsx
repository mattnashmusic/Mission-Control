"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { refreshIfStale, refreshNow } from "@/app/actions/refresh";

function ago(iso: string | null) {
  if (!iso) return "never";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

// "Updated 4 min ago · Refresh". On open it quietly syncs anything older than
// 15 minutes, then reloads the page's data if something changed.
export default function DataFreshness({ lastUpdated }: { lastUpdated: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    startTransition(async () => {
      const { ran } = await refreshIfStale();
      if (ran) router.refresh();
    });
  }, [router]);

  return (
    <div className="flex items-center gap-3 text-xs text-zinc-500">
      <span>{pending ? "Updating…" : `Updated ${ago(lastUpdated)}`}</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await refreshNow();
            if (!result.ok) setError(result.errors.join("; "));
            router.refresh();
          })
        }
        className="rounded-md border border-[#333] px-2 py-1 text-zinc-300 hover:text-white disabled:opacity-50"
      >
        Refresh
      </button>
      {error && <span className="text-amber-300">{error}</span>}
    </div>
  );
}
