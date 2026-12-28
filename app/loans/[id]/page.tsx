import Link from "next/link";
import { AdminFrame } from "@/components/AdminFrame";
import { LoanActions } from "@/components/LoanActions";
import { StatusBadge } from "@/components/StatusBadge";
import { requireSession } from "@/lib/auth";
import { formatInr } from "@/lib/money";
import { getLoanBundle } from "@/lib/queries";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function rupeesToPaise(value: string) {
  const [rupees, fraction = "00"] = value.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}

export default async function LoanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  try {
    await requireSession();
  } catch {
    redirect("/login");
  }

  const { id } = await params;
  const loanId = Number(id);
  if (!Number.isInteger(loanId) || loanId <= 0) {
    notFound();
  }

  let data;
  try {
    data = await getLoanBundle(loanId);
  } catch {
    notFound();
  }

  return (
    <AdminFrame title={data.borrower.name}>
      <p>
        <Link href="/borrowers">Back to borrowers</Link>
      </p>
      <section className="panel">
        <div className="item-head">
          <h2>Loan {data.loan.id}</h2>
          <StatusBadge
            status={data.loan.status === "closed" ? "Closed" : data.loan.thisMonthStatus}
          />
        </div>
        <p>Phone: {data.borrower.phone}</p>
        <p>Original principal: {formatInr(rupeesToPaise(data.loan.principal))}</p>
        <p>
          Remaining principal: {formatInr(rupeesToPaise(data.loan.remainingPrincipal))}
        </p>
        <p>Monthly interest: {data.loan.monthlyRate}%</p>
        <p>Start date: {data.loan.startDate}</p>
        <p>Due day: {data.loan.dueDay} of each month</p>
        <p>Unpaid interest: {formatInr(rupeesToPaise(data.loan.unpaidInterest))}</p>
      </section>
      <LoanActions
        loanId={data.loan.id}
        remainingPrincipal={data.loan.remainingPrincipal}
        unpaidInterest={data.loan.unpaidInterest}
        canClose={data.loan.remainingPrincipalPaise === 0 && data.loan.status !== "closed"}
        closed={data.loan.status === "closed"}
        overdue={data.loan.thisMonthStatus === "Overdue"}
        borrowerName={data.borrower.name}
        today={data.today}
      />
      <section className="stack section-gap">
        <h2>Monthly interest</h2>
        <ul className="item-list">
          {data.months.map((month) => (
            <li className="item" key={month.month}>
              <div className="item-head">
                <h3>{month.month}</h3>
                <StatusBadge status={month.status} />
              </div>
              <p>Due on {month.dueDate}</p>
              <p>Interest due: {formatInr(rupeesToPaise(month.interestDue))}</p>
              <p>Still unpaid: {formatInr(rupeesToPaise(month.unpaid))}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="stack section-gap">
        <h2>Payment history</h2>
        {data.payments.length ? (
          <ul className="item-list">
            {data.payments.map((payment) => (
              <li className="item" key={payment.id}>
                <div className="item-head">
                  <h3>{payment.type === "interest" ? "Interest" : "Principal"}</h3>
                  <p className="card-value">{formatInr(payment.amountPaise)}</p>
                </div>
                <p>Date: {payment.date}</p>
                <p>Notes: {payment.notes || "None"}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="status-line">No payments recorded yet.</p>
        )}
      </section>
    </AdminFrame>
  );
}
