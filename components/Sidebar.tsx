"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CLASSIC_PAGES, NAV_AREAS, isActive, type NavItem } from "@/lib/nav";
import { logout } from "@/app/login/actions";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`rounded-lg px-3 py-2 ${active ? "bg-[#1f1f22] font-semibold text-white" : "text-zinc-400 hover:text-white"}`}
    >
      {item.label}
    </Link>
  );
}

export default function Sidebar({ showLogout }: { showLogout: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-[#222] bg-[#111] px-4 py-6 md:flex">
      <h1 className="mb-8 px-3 text-xl font-bold">Matt Nash</h1>

      {NAV_AREAS.length > 0 && (
        <nav aria-label="Main" className="mb-8 flex flex-col gap-1 text-sm">
          {NAV_AREAS.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} />
          ))}
        </nav>
      )}

      <nav aria-label="Classic pages" className="flex flex-col gap-1 text-sm">
        <div className="px-3 pb-1 text-[11px] uppercase tracking-[0.12em] text-zinc-500">Classic</div>
        {CLASSIC_PAGES.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2 px-3 pt-8 text-xs text-zinc-500">
        <a href="/door.html" className="hover:text-white">
          Door scanner ↗
        </a>
        {showLogout && (
          <form action={logout}>
            <button type="submit" className="hover:text-white">
              Log out
            </button>
          </form>
        )}
      </div>
    </aside>
  );
}
