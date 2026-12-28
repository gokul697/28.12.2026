import { SetupForm } from "@/components/SetupForm";
import { pinIsSet } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  let pinReady = false;
  let databaseError = false;

  try {
    pinReady = await pinIsSet();
  } catch {
    databaseError = true;
  }

  if (pinReady) {
    redirect("/login");
  }

  return (
    <main className="page">
      <h1>Set up FinanceFlow</h1>
      <p className="lead">Create a PIN so only you can open the loan records.</p>
      {databaseError ? (
        <p className="alert alert-error" role="alert">
          The loan database is not connected yet. Add the Supabase DATABASE_URL
          and try again.
        </p>
      ) : (
        <SetupForm />
      )}
    </main>
  );
}
