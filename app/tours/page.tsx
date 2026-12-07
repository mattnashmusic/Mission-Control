import { redirect } from "next/navigation";
import { defaultTourSlug } from "@/lib/tours";

export const dynamic = "force-dynamic";

export default async function ToursPage() {
  const slug = await defaultTourSlug();
  if (!slug) return <p className="text-zinc-400">No tours yet.</p>;
  redirect(`/tours/${slug}`);
}
