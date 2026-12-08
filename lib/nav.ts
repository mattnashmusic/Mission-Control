// The Mission Control menu. New areas are added to NAV_AREAS as they're built
// (Inbox, Tours, Merch, Fans, Settings). CLASSIC_PAGES are today's pages, kept
// working at their existing addresses until their new versions replace them.
export type NavItem = { href: string; label: string; icon: string };

export const NAV_AREAS: NavItem[] = [
  { href: "/today", label: "Today", icon: "☀️" },
  { href: "/inbox", label: "Inbox", icon: "📥" },
  { href: "/campaigns", label: "Campaigns", icon: "📣" },
  { href: "/tours", label: "Tours", icon: "🎟️" },
  { href: "/fans", label: "Fans", icon: "👥" },
  { href: "/settings", label: "Settings", icon: "⚙️" },
];

export const CLASSIC_PAGES: NavItem[] = [
  { href: "/", label: "Home", icon: "🏠" },
  { href: "/fsh", label: "FSH", icon: "🎣" },
  { href: "/email", label: "Email", icon: "✉️" },
  { href: "/tour", label: "Tour", icon: "🌍" },
  { href: "/funnels", label: "Funnels", icon: "🔻" },
  { href: "/tour-vote", label: "Tour Vote", icon: "🗳️" },
  { href: "/rebirth-part-2-registrations", label: "Rebirth Part 2 Registrations", icon: "📝" },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}
