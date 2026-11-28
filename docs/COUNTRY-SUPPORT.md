# Country support — what is and is not validated

These are portfolio products. Nothing here claims legal, tax or regulatory compliance for any country.

| Area | What works everywhere | Not validated / not claimed |
|---|---|---|
| Language | English only (owner decision) | No translations, no right-to-left layout |
| Dates and times | Stored in UTC; formatted with `Intl`; BookFlow shows free times in the customer's own time zone (DST-safe) | Public holidays per country |
| Money | Any ISO 4217 currency chosen per workspace (checked with `Intl.supportedValuesOf("currency")`), amounts in whole cents | Tax rules, e-invoicing formats, VAT/GST compliance |
| Phone and address | Free-text fields, stored as typed | Format validation per country |
| Privacy | Data export and account deletion in every app; demo data deleted after 24 h | GDPR/DPDP certification; data stays in the Supabase region chosen at setup |
| OutreachOS eligibility | Reads who may apply (India, worldwide, regions, restrictions) from the job text and quotes the sentence | Visa or employment law advice; your own check always overrides |
| Payments | None — no card data is handled | — |

When a country-specific feature is added, it is listed here only after it has been tested.
