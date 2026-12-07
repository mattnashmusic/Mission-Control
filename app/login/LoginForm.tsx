"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="mt-6 flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="password" className="text-sm text-zinc-400">
        Password
      </label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        className="rounded-lg border border-[#333] bg-[#181818] px-3 py-2.5 text-base text-white outline-none focus:border-zinc-400"
      />
      <button
        type="submit"
        disabled={pending}
        className="mt-1 rounded-lg bg-white px-3 py-2.5 font-semibold text-black hover:bg-zinc-200 disabled:opacity-60"
      >
        {pending ? "Logging in…" : "Log in"}
      </button>
      {state.error && <p className="text-sm text-red-400">{state.error}</p>}
    </form>
  );
}
