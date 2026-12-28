import { LoginForm } from "@/components/LoginForm";
import { pinIsSet } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  let pinReady = false;
  let databaseError = false;

  try {
    pinReady = await pinIsSet();
  } catch {
    databaseError = true;
  }

  if (databaseError) {
    return (
      <main className="page">
        <h1>FinanceFlow</h1>
        <p className="alert alert-error" role="alert">
          The loan database is not connected yet. Add the Supabase DATABASE_URL
          and try again.
        </p>
      </main>
    );
  }

  if (!pinReady) {
    redirect("/setup");
  }

  return (
    <main className="page">
      <h1>FinanceFlow</h1>
      <p className="lead">Enter your PIN to see loans and payments.</p>
      <LoginForm />
    </main>
  );
}
