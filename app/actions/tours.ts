"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function requireSignedIn() {
  if (!authConfigured()) return;
  const store = await cookies();
  if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) throw new Error("Not signed in");
}

function money(value: FormDataEntryValue | null) {
  const text = String(value ?? "").replace(/[€\s]/g, "").replace(",", ".");
  if (text === "") return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

// Economics tab: costs, capacity and price for one show.
export async function saveShowEconomics(formData: FormData) {
  await requireSignedIn();
  const showId = String(formData.get("showId") ?? "");
  const tourSlug = String(formData.get("tourSlug") ?? "");
  const capacity = money(formData.get("capacity"));
  await prisma.tourShow.update({
    where: { id: showId },
    data: {
      venueHire: money(formData.get("venueHire")) ?? 0,
      production: money(formData.get("production")) ?? 0,
      travel: money(formData.get("travel")) ?? 0,
      capacity: capacity === null ? null : Math.round(capacity),
      ticketPrice: money(formData.get("ticketPrice")),
    },
  });
  revalidatePath(`/tours/${tourSlug}`, "layout");
}

// Economics tab: planned ad budget and the blended cost-per-ticket target.
export async function saveTourTargets(formData: FormData) {
  await requireSignedIn();
  const tourId = String(formData.get("tourId") ?? "");
  const tourSlug = String(formData.get("tourSlug") ?? "");
  await prisma.tour.update({
    where: { id: tourId },
    data: {
      plannedAdBudget: money(formData.get("plannedAdBudget")),
      blendedCptTarget: money(formData.get("blendedCptTarget")),
    },
  });
  revalidatePath(`/tours/${tourSlug}`, "layout");
}
