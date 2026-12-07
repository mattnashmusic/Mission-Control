"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  authConfigured,
  createSessionValue,
  safeEqual,
  safeNextPath,
  SESSION_COOKIE,
  SESSION_DAYS,
} from "@/lib/auth";

export type LoginState = { error?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!authConfigured()) return { error: "Login isn't switched on yet." };
  const password = String(formData.get("password") ?? "");
  // A short pause on every attempt makes guessing slow
  await new Promise((r) => setTimeout(r, 500));
  if (!safeEqual(password, process.env.MC_PASSWORD ?? "")) return { error: "Wrong password." };

  (await cookies()).set(SESSION_COOKIE, await createSessionValue(), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  redirect(safeNextPath(formData.get("next")));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
