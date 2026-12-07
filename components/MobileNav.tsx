import Link from "next/link";
import { CLASSIC_PAGES, NAV_AREAS } from "@/lib/nav";

// Phone menu: one icon per page, new areas first, then the Classic pages.
export default function MobileNav() {
  const items = [...NAV_AREAS, ...CLASSIC_PAGES];
  return (
    <nav className="sticky top-0 z-50 flex gap-2 overflow-x-auto border-b border-[#222] bg-[#111]/95 px-4 py-3 backdrop-blur md:hidden">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-label={item.label}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#333] bg-[#181818] text-2xl"
        >
          {item.icon}
        </Link>
      ))}
    </nav>
  );
}
