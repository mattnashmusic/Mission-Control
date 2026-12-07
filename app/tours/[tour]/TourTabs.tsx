"use client";

import { usePathname } from "next/navigation";
import { TabLink } from "@/components/mc/ui";

export default function TourTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/tours/${slug}`;
  const tabs = [
    { href: base, label: "Overview", match: (p: string) => p === base || p.startsWith(`${base}/shows`) },
    { href: `${base}/campaigns`, label: "Campaigns" },
    { href: `${base}/tickets`, label: "Tickets" },
    { href: `${base}/door`, label: "Door" },
    { href: `${base}/economics`, label: "Economics" },
  ];
  return (
    <nav className="flex gap-6 overflow-x-auto border-b border-[#222]">
      {tabs.map((tab) => (
        <TabLink key={tab.href} href={tab.href} active={tab.match ? tab.match(pathname) : pathname.startsWith(tab.href)}>
          {tab.label}
        </TabLink>
      ))}
    </nav>
  );
}
