# FinanceFlow

Admin app for tracking monthly-interest loans. The site runs on Vercel. Loan records live in Supabase Postgres.

## What it does

- One admin PIN
- Borrowers, loans, interest payments, and principal repayments
- Dashboard alerts when interest is overdue
- WhatsApp reminder the admin can review before sending

Amounts are stored as integer paise. Principal and interest stay separate.

## Production

The live app is at [https://financeflow-six-psi.vercel.app](https://financeflow-six-psi.vercel.app).

On first visit, open that address. FinanceFlow sends you to **Set up FinanceFlow**. Create the admin PIN there:

1. Enter a business name.
2. Choose a PIN with 4 to 8 digits.
3. Type the PIN again.
4. Tap **Save PIN and continue**.

Only you should create this PIN. After it is saved, later visits ask for the PIN on the login page.

The Vercel project is `highered/financeflow`. Loan tables use Row Level Security. The browser never receives the database URL or a Supabase service key.

Vercel git auto-deploy is not connected. The GitHub remote still holds the earlier local tracker until this Next.js rebuild is committed and pushed.

## Local setup

1. Copy `.env.example` to `.env` and fill in the values.
2. For a local Postgres used only while building: `npx prisma dev`
3. Apply tables: `npx prisma migrate dev`
4. Install and start:

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and create the admin PIN if setup asks for one.

## Vercel and Supabase

1. Create a Supabase project, or install Supabase from the Vercel Marketplace. The Marketplace resource for this app is `financeflow-db`.
2. The app can use `DATABASE_URL` / `DIRECT_URL`, or the Marketplace names `POSTGRES_PRISMA_URL`, `POSTGRES_URL`, and `POSTGRES_URL_NON_POOLING`.
3. Copy the pooled URL into `DATABASE_URL` and the session or direct URL into `DIRECT_URL` when you paste URLs yourself.
4. Set `SESSION_SECRET`.
5. Run `npx prisma migrate deploy` against Supabase.
6. Add the same environment variables on the Vercel project.
7. Deploy the Next.js app.

Keep `.env` files off Git. Keep `DATABASE_URL`, `DIRECT_URL`, and `SESSION_SECRET` on the server.
