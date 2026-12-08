"use client";

import { usePathname } from "next/navigation";
import { TabLink } from "@/components/mc/ui";

export default function FansTabs() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-6 border-b border-[#222]">
      <TabLink href="/fans" active={pathname === "/fans" || (pathname.startsWith("/fans/") && !pathname.startsWith("/fans/email"))}>
        People
      </TabLink>
      <TabLink href="/fans/email" active={pathname.startsWith("/fans/email")}>
        Email map
      </TabLink>
    </nav>
  );
}
