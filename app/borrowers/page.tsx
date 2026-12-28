import Link from "next/link";
import { AdminFrame } from "@/components/AdminFrame";
import { StatusBadge } from "@/components/StatusBadge";
import { requireSession } from "@/lib/auth";
import { formatInr } from "@/lib/money";
import { listBorrowers } from "@/lib/queries";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function rupeesToPaise(value: string) {
  const [rupees, fraction = "00"] = value.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}

export default async function BorrowersPage() {
  try {
    await requireSession();
  } catch {
    redirect("/login");
  }

  const borrowers = await listBorrowers();

  return (
    <AdminFrame title="Borrowers">
      {borrowers.length ? (
        <ul className="item-list">
          {borrowers.map((borrower) => (
            <li className="item" key={borrower.id}>
              <div className="item-head">
                <h2>{borrower.name}</h2>
                <StatusBadge status={borrower.thisMonthStatus} />
              </div>
              <p>Phone: {borrower.phone}</p>
              <p>
                Outstanding principal:{" "}
                {formatInr(rupeesToPaise(borrower.outstandingPrincipal))}
              </p>
              {borrower.loans.map((loan) => (
                <p key={loan.id}>
                  Loan {loan.id}: {formatInr(rupeesToPaise(loan.remainingPrincipal))}{" "}
                  remaining · {loan.thisMonthStatus} ·{" "}
                  <Link href={`/loans/${loan.id}`}>Open loan</Link>
                </p>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="status-line">No borrowers yet.</p>
          <Link className="btn" href="/loans/new">
            Add loan
          </Link>
        </>
      )}
    </AdminFrame>
  );
}
