import { AdminFrame } from "@/components/AdminFrame";
import { SettingsForm } from "@/components/SettingsForm";
import { requireSession } from "@/lib/auth";
import { getBusinessName } from "@/lib/queries";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  try {
    await requireSession();
  } catch {
    redirect("/login");
  }

  return (
    <AdminFrame title="Settings">
      <SettingsForm businessName={await getBusinessName()} />
    </AdminFrame>
  );
}
