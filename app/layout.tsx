import "./globals.css";
import { ReactNode } from "react";
import MobileNav from "@/components/MobileNav";
import Sidebar from "@/components/Sidebar";
import { authConfigured } from "@/lib/auth";

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const loginOn = authConfigured();
  return (
    <html lang="en">
      <body className="bg-[#0b0b0b] text-white">
        {!loginOn && (
          <div className="bg-amber-500/15 px-4 py-2 text-center text-xs text-amber-200">
            Login isn&apos;t switched on yet: add MC_PASSWORD and MC_SESSION_SECRET in Vercel to protect Mission Control.
          </div>
        )}
        <div className="flex min-h-screen">
          <Sidebar showLogout={loginOn} />

          <div className="flex min-h-screen min-w-0 flex-1 flex-col">
            <MobileNav />
            <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
