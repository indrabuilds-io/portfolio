# 0007 — No loading.tsx under /app

**Situation.** G1 added `app/app/loading.tsx` skeletons. DocuDesk's upload message ("1 file uploaded") disappeared and six browser
steps failed: after `revalidatePath('/app', 'layout')` the Suspense boundary re-suspends and client components remount, losing state.
Earlier, on another project, pages under loading.tsx also returned 200 instead of 404 after `notFound()`.

**Decision.** No loading.tsx under `/app`. Buttons show their pending text (`SubmitButton`) while actions run.

**Cost.** No skeleton on slow page loads.
