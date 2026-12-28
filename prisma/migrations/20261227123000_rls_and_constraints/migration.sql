ALTER TABLE "loans"
  ADD CONSTRAINT "loans_principal_positive" CHECK ("principal_paise" > 0),
  ADD CONSTRAINT "loans_remaining_nonnegative" CHECK ("remaining_principal_paise" >= 0),
  ADD CONSTRAINT "loans_rate_positive" CHECK ("monthly_rate_bps" > 0 AND "monthly_rate_bps" <= 10000),
  ADD CONSTRAINT "loans_due_day_range" CHECK ("due_day" >= 1 AND "due_day" <= 31),
  ADD CONSTRAINT "loans_status_allowed" CHECK ("status" IN ('active', 'closed'));

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_paise" > 0),
  ADD CONSTRAINT "payments_type_allowed" CHECK ("type" IN ('interest', 'principal'));

ALTER TABLE "borrowers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "loans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "login_attempts" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "borrowers",
      "loans",
      "payments",
      "reminders",
      "settings",
      "audit_events",
      "login_attempts"
    FROM anon, authenticated;
  END IF;
END $$;
