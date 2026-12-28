import { AddLoanForm } from "@/components/AddLoanForm";
import { AdminFrame } from "@/components/AdminFrame";
import { requireSession } from "@/lib/auth";
import { todayISO } from "@/lib/interest";
import { listBorrowers } from "@/lib/queries";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AddLoanPage() {
  try {
    await requireSession();
  } catch {
    redirect("/login");
  }

  const borrowers = await listBorrowers();

  return (
    <AdminFrame title="Add loan">
      <p className="lead">Enter the borrower and the monthly interest details.</p>
      <AddLoanForm
        today={todayISO()}
        borrowers={borrowers.map((borrower) => ({
          id: borrower.id,
          name: borrower.name,
          phone: borrower.phone,
        }))}
      />
    </AdminFrame>
  );
}
