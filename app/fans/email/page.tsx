import EmailPage from "@/app/email/page";
import FansTabs from "../FansTabs";

// The email audience map (also on the Classic Email page), now under Fans.
export default function FansEmailPage() {
  return (
    <div className="space-y-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <h1 className="text-2xl font-bold">Fans</h1>
        <FansTabs />
      </div>
      <EmailPage />
    </div>
  );
}
