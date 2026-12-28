import { AdminFrame } from "@/components/AdminFrame";
import { DashboardActions } from "@/components/DashboardActions";
import { StatusBadge } from "@/components/StatusBadge";
import { requireSession } from "@/lib/auth";
import { formatInr } from "@/lib/money";
import { getDashboard } from "@/lib/queries";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function rupeesToPaise(value: string) {
  const [rupees, fraction = "00"] = value.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}

export default async function DashboardPage() {
  try {
    await requireSession();
  } catch {
    redirect("/login");
  }

  const data = await getDashboard();

  return (
    <AdminFrame title="Dashboard">
      <p className="lead">Today is {data.today}.</p>
      <section className="cards" aria-label="This month summary">
        <article className="card">
          <p className="card-label">Total lent</p>
          <p className="card-value">{formatInr(rupeesToPaise(data.totalLent))}</p>
        </article>
        <article className="card">
          <p className="card-label">Outstanding principal</p>
          <p className="card-value">
            {formatInr(rupeesToPaise(data.outstandingPrincipal))}
          </p>
        </article>
        <article className="card">
          <p className="card-label">Interest expected this month</p>
          <p className="card-value">
            {formatInr(rupeesToPaise(data.interestExpectedThisMonth))}
          </p>
        </article>
        <article className="card">
          <p className="card-label">Paid this month</p>
          <p className="card-value">{formatInr(rupeesToPaise(data.paidThisMonth))}</p>
        </article>
        <article className="card">
          <p className="card-label">Overdue borrowers</p>
          <p className="card-value">{data.overdueCount}</p>
        </article>
      </section>
      <section className="stack section-gap">
        <h2>Overdue reminders</h2>
        {data.overdue.length ? (
          <ul className="item-list">
            {data.overdue.map((item) => (
              <li className="item" key={item.loanId}>
                <div className="item-head">
                  <h3>{item.name}</h3>
                  <StatusBadge status="Overdue" />
                </div>
                <p>Phone: {item.phone}</p>
                <p>Unpaid interest: {formatInr(rupeesToPaise(item.overdueInterest))}</p>
                <p>Due date: {item.dueDate}</p>
                <p>
                  {item.reminderSent
                    ? "A reminder for this overdue month was already prepared."
                    : "No reminder has been prepared for this overdue month yet."}
                </p>
                <DashboardActions loanId={item.loanId} name={item.name} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="status-line">No overdue borrowers today.</p>
        )}
      </section>
    </AdminFrame>
  );
}
