import { safeNextPath } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const metadata = { title: "Log in · Mission Control" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  // Covers the whole screen, including the menu from the root layout
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0b0b0b] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#222] bg-[#111] p-6">
        <h1 className="text-xl font-bold text-white">Mission Control</h1>
        <p className="mt-1 text-sm text-zinc-400">Log in to continue.</p>
        <LoginForm next={safeNextPath(next)} />
      </div>
    </div>
  );
}
