# Tulirr Ghee business manager

This is the Next.js app from the supplied ZIP. PROJECT_AUDIT.md records the earlier version. The app uses the existing Supabase Auth seller account and the logo in public/.

## Updating the existing project

1. Back up the database. Compare the deployed tables with supabase/schema.sql and the earlier 20261214 migration. The new billing migration assumes that structure, including payments_amount_check. Do not rerun the base schema on an existing database.
2. In Supabase SQL Editor, run supabase/migrations/20261215000000_keepalive_rpc.sql and then supabase/migrations/20261215000001_billing.sql once. Commit the migration before using Processing. Only an empty installation needs schema.sql and 20261214_create_ghee_order.sql first.
3. Keep NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in the existing Vercel project. Use the publishable or legacy anon key. Set CRON_SECRET to a random server-only value. The cron can also use existing SUPABASE_URL and SUPABASE_ANON_KEY overrides.
4. Merge the source into the repository connected to that project. Deploy to production there to retain its domain and register the cron. For local work copy .env.example to .env.local, supply values, run npm install and npm run dev. Use npm run build for production.

## Seller workflow

- Select a name and phone suggestion to reuse a contact. Edits to that contact affect other orders linked to it. Use Switch customer to change the association. Product edits change the invoice line and add unfamiliar names to suggestions.
- Each product subtotal is rounded to paise. GST is rounded per line at the entered rate. Charges are added and the flat rupee discount is deducted afterwards. Confirm the intended tax treatment before issuing bills. Legacy GST flags have no known rate and require a rate or explicit zero on edit.
- Enter the cumulative paid amount. Corrections append the difference. Rollback posts the opposite amount once and preserves the history. Reverse later corrections first if reversal would put the balance outside zero to total. Cancelled orders are excluded from dashboard sales and outstanding.
- Expenses opens private CP, SP and adjustment data. PDFs use freshly fetched billing data. Browser sharing falls back to download. Allow pop-ups for printing or print from the downloaded PDF.
- Vercel calls the protected route daily at 09:00 UTC. It returns 204 except every fifth UTC day starting 15 December 2026, when it calls keep_alive with up to three attempts. A missed run has no automatic catch-up. [Supabase inactivity guidance](https://supabase.com/docs/guides/platform/free-project-pausing) explains why a five-day ping cannot guarantee Free plan availability.
