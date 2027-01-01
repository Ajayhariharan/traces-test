# Participant sign-in on traces27-test

## Try the deployment

1. Open https://traces27-test.netlify.app/dashboard on a phone or desktop. Use only synthetic data.
2. Enter TX90001@gmail.com and 12/03/2005. This is a synthetic alias. There is no mailbox check or email delivery on this site.
3. Copy the ID at the top. Paste into a text editor and check TX90001. Deny clipboard permissions to try legacy copy or manual selection.
4. Refresh. Check the same team and selected event remain. Confirm Logout, then sign in with tx90001 and 2005-03-12. Repeat with tx90001@student.example.edu. Compare profile, team, payment status and events.
5. Try a wrong date, an unknown email and a malformed ID. Each should fail with no ID. Test several signed-in Google accounts in your regular browser. Sign-in uses the website alone.
6. Run node --test tests/*.test.mjs and npm.cmd run build from traces-test. Visit /odin for admin and coordinator checks.

The test site has no live registration feed. The 175 seeded accounts store their synthetic Gmail aliases in the test database. The profile and team list read them from authenticated API responses. These addresses are test labels only. Never send mail to them. With neither script setting present, the test-only server maps TX9xxxx addresses at gmail.com, student.example.edu and example.org to their synthetic TX IDs. No mail is sent by Netlify. **Do not promote this alias mode or the test endpoint configuration to production.** When connecting a sheet, both settings below must be configured. This automatically disables the aliases.

## Connect a separate test form later

1. Use only an isolated response spreadsheet with invented registrations and controlled delivery addresses. Never point test at live data. Ensure one Participant ID column, one DOB or date of birth column, a name column, gender, and an email column recognized by Code.gs. Check the response tab name and spreadsheet timezone. Use date cells or ISO or day-first DOB strings.
2. In the bound script project paste the entire Code.gs. Keep the same script project for any existing counters, trigger and issued reservations. Never clear properties. Set TRACES_TEST_SCRIPT_SECRET to a random server secret of at least 32 characters under Script Properties. Run runTracesSetup once as the owner and authorize. Verify a single spreadsheet submit trigger for onFormSubmit_. Do not run the trigger by hand.
3. Deploy as a web app executing as the owner with access for anyone so Netlify can POST without Google sign-in. GET returns instructions only. POST requires the secret. Use the /exec deployment URL. Keep the secret out of Git, browser code, and URLs.
4. On traces27-test only, configure Netlify Functions variables TRACES_TEST_SCRIPT_URL, TRACES_TEST_SCRIPT_SECRET and the test API's existing Importer credential as TRACES_IMPORT_TOKEN. Keep the existing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and VITE_ENABLE_BACKEND_SECURITY=true. Redeploy the test site. Never use production keys. No schema change or migration is needed.
5. With permission to create synthetic registrations, submit a new test form. Verify one ID, one notification and a successful email login. Missing records use the existing insert-only import with conflict protection. Existing IDs are never overwritten. Test duplicate emails with equal and distinct DOBs. Use the mock suite for blank ID and interleaving checks without touching real data.
6. After verification remove old lookup links from confirmations and emails. In Apps Script Manage deployments archive any old public lookup versions, including alternate URLs. Check old URLs no longer return an ID. Keep the form trigger and new POST deployment. Nothing has been changed on Google yet.

## Suggested form confirmation

Thank you for registering for TRACES '27! Open https://traces27-test.netlify.app and choose Profile. Sign in with your registered email and date of birth (DD/MM/YYYY or YYYY-MM-DD). Your Participant ID will appear at the top of your profile. Copy it for teams, events and check-in. If your registration is still syncing, try again shortly.

Use https://tracesofficial.in only after a separate approved production release.

## Security and verification

DOB is predictable and may be public. It does not prove mailbox ownership. Keep this test synthetic. The login response excludes DOB. The existing separate Edge Function still returns DOB in participant rows. Review participant-privacy.patch before deploying the Edge Function separately. The patch passed git apply --check and has not been applied. No Supabase changes were made. The Netlify throttle allows 15 requests per client IP per minute per warm process. Cold starts and distributed instances can reset or split counts. The existing direct Edge endpoint needs its own shared limit before public rollout.

Build and TypeScript passed. Browser tests on the published site at widths 390 and 1366 verified synthetic Gmail and institutional aliases, lower-case ID, both date formats, identical profile, selected event and team, no horizontal overflow, copy feedback and clipboard contents, reload, confirmed logout and re-login. Admin and TARANG coordinator sessions passed. Live incorrect DOB, unknown email, malformed email and unknown ID returned only a generic error. Tests simulate a trigger interleaving, duplicate addresses, ID issuance, retry, rate limit, missing registration import, database failure and sheet recovery. Real Google delivery, multiple signed-in Google accounts, simultaneous Google workers, clipboard denial, separate jury-only credentials and real database imports were not exercised.

## Files

- src/components/LoginModal.tsx and src/pages/Dashboard.tsx implement the single field and gold ID panel.
- src/lib/helpdesk.ts, src/pages/CartPage.tsx, src/pages/SectionPages.tsx and public/test-registration.html update instructions.
- netlify/functions/lookup.mjs, netlify/participant-login.mjs, netlify/participant-login.d.mts, netlify/login-source.mjs, netlify/login-source.d.mts and vite-sheets-plugin.ts handle login, test aliases, throttling and server configuration.
- netlify/registration-sheet.mjs and netlify/registration-sync.mjs reuse parsing and insert-only import.
- tests/participant-login.test.mjs and tests/email-login.test.mjs cover the login and script.
- google/Code.gs, google/participant-privacy.patch and google/TEST-LOGIN.md provide the complete script, proposed Edge change and this guide.
