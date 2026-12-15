# Project audit and update notes

## Changes made in this update

- Kept the existing `public/tulirr-ghee-logo.webp` asset unchanged.
- Kept the React hooks at the top level before every conditional return, preventing the previously reported hook-order mismatch.
- Removed the sample/demo customer and order records. When Supabase configuration is absent, the app now displays a setup screen rather than presenting temporary data as real business data.
- Removed local-only order/payment/status fallbacks. Business changes now require an authenticated Supabase session.
- Added display handling and filtering for the database's `cancelled` order status.
- Excluded cancelled orders from the dashboard sales and outstanding totals.
- Replaced the hard-coded date and evening greeting with values based on the current browser date/time.
- Added a TypeScript check script and expanded deployment/database setup documentation.

## Findings that remain / not represented as completed

1. **One line per order:** the current database function and UI store one product line in each order. Multi-line invoices need a schema/RPC/UI/PDF change.
2. **GST:** the checkbox only stores `gst_enabled`; it does not calculate tax. The current PDF is not a compliant GST tax invoice.
3. **Payments:** later payments use the `other` method and a browser prompt. A payment method/reference/date form and server-side aggregate-balance validation should be added before broader use.
4. **Master data:** customer and product editing screens are not implemented. Customers are summarized from orders; product names are suggested from the catalogue/local suggestions.
5. **Inventory:** no stock ledger, purchase entries, or stock deduction is implemented.
6. **Invoice numbering/auditability:** the RPC generates a unique reference, but there is no configurable statutory series, financial-year sequence, or audit log.
7. **Existing database compatibility:** `supabase/schema.sql` is a fresh-project schema, not a migration verified against the user's current Supabase database. Back up and inspect existing tables before applying it.

## Verification status

- The ZIP archive is checked for integrity after packaging.
- The original logo file is retained byte-for-byte in the updated project.
- A full Next.js production build and end-to-end Supabase test could not be completed in this environment because dependency installation from the package registry timed out. Run `npm install`, `npm run typecheck`, and `npm run build` locally or in Vercel before treating this as production-verified.
