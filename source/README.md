# TECH LOGISTICS63 — TMS

A working transportation management system for USA and Canada trucking: carriers, trucks, drivers,
loads, dispatch, brokers, documents, accounting, CRM, tracking and reports.

Stack: React + TypeScript, Tailwind CSS, Vite, Supabase (Postgres + Auth + Storage + row level security),
Lucide icons, Recharts. No paid service is required.

## Run with VS Code Live Server (no install)

The ready-built app is in the zip root (`index.html`, `assets/`, `cars/`, `sw.js`).

1. Unzip the folder and open it in VS Code.
2. Right-click `index.html` in the root and pick **Open with Live Server**.
3. The browser opens `http://127.0.0.1:5500/index.html#/`. Sign in or create the owner account.
4. Pages use `#` links (`#/loads`, `#/dispatch`), so refresh and back/forward work on Live Server.

The full source code is in the `source/` folder of the zip.

## Start the app from source (development)

```bash
cd source
npm install
npm run dev
```

Open the local address that Vite prints (default http://127.0.0.1:5183).

With no Supabase keys the app works on this device: every module works and data stays in this browser.

- **Accounts and approval:** sign up with `dispatcher@techlogistics63.com` first. That account is the owner
  and becomes an active Super Admin. Every other sign-up waits as `pending` until the owner approves it in
  **Admin & Users**. A waiting user can email the approval request to the owner from the waiting screen.
- **Own storage per user:** every account has its own data key in this browser. Uploaded files go to that
  user's own IndexedDB space, not into the app code or another user's space. The Documents page downloads them again.
- **One session per tab:** two people can sign in on two tabs of the same computer. When the owner approves,
  blocks or changes a role, the other open tab updates by itself.
- **Start real work:** open **Settings -> Data storage -> Remove sample data**. Your account, login and
  company stay; sample loads, trucks, carriers and files are removed. **Reset my data to samples** brings the
  samples back.
- **Across devices:** Without keys the app is one browser only. For approval and shared files from different phones or
  laptops, connect the free Supabase project below. Then every active user works on the same company data.

## Login security with email OTP (free EmailJS plan)

Every sign in and sign up now needs a 6-digit code sent to the user's Gmail. Only the person who
owns that inbox can enter. This stops anyone from using the owner Gmail on another phone.

1. Go to https://www.emailjs.com and sign up with `dispatcher@techlogistics63.com` (free plan).
2. Open **Email Services -> Add New Service**, pick **Gmail**, and connect your Gmail. Copy the **Service ID**.
3. Open **Email Templates -> Create New Template**. Set the template variables:
   - `{{to_email}}` (recipient)
   - `{{otp_code}}` (the 6-digit code)
   - `{{app_name}}` (TECH LOGISTICS63)
   Save and copy the **Template ID**.
4. Open **Account -> API Keys** and copy the **Public Key**.
5. In the app, sign in as owner, open **Admin & Users -> Email (OTP) connection**, paste the three values,
   and click **Save**. Or put them in `.env` before building:

```
VITE_EMAILJS_SERVICE_ID=service_xxx
VITE_EMAILJS_TEMPLATE_ID=template_jnbk0ap
VITE_EMAILJS_PUBLIC_KEY=xxxxxxxx
```

How it works:
- Sign in: enter the Gmail, a 6-digit code is emailed, enter the code to complete login. The owner uses the same flow.
- Sign up: enter name and Gmail, then the code. After the code is verified, set the password and confirm it.
  The request then goes to the owner. The account stays pending until the owner clicks Allow.
- Forgot password: enter the Gmail, verify the code, then set a new password.
- Codes expire in 10 minutes. 3 wrong codes lock that email for 30 minutes.
- The code is stored only as a salted PBKDF2 hash in the Firebase collection `otp_codes` so verification works across devices.
- Spaces and hidden characters are removed from the entered code before the check.
- If a new code is requested, the older code stays valid until its own 10-minute expiry. Its hash is kept in a
  second document named `<email>.prev` in the same `otp_codes` collection. This stops a resend from making the
  earlier email say "Wrong code". Both documents are removed after a successful check.
- Every Firestore call uses a free Firebase Anonymous sign-in token. Enable **Authentication -> Sign-in method -> Anonymous**.
- Without EmailJS configured, no code can be sent and the app shows a clear error. There is no fallback.

## Firebase access requests only (free Spark plan, no card, no Supabase)

Firebase is used ONLY for sign-up access requests. No loads, trucks, invoices or other TMS data are sent to Firebase.

1. Go to https://console.firebase.google.com, sign in with your Gmail, and create a project (free Spark plan).
2. Open **Build -> Authentication -> Get started -> Sign-in method -> Anonymous** and **Enable** it. The app needs this free anonymous sign-in for every Firestore call.
3. Open **Build -> Firestore Database -> Create database**. Pick a region. Start in production mode.
4. Open the **Rules** tab, replace all rules with the contents of `firestore.rules` (the full file is in the project root and in `source/firestore.rules`), and click **Publish**.
   The rules allow only `access_requests` and `otp_codes`, require a signed-in Firebase user, check every field, block listing of `otp_codes`, and deny everything else.
5. Open **Project settings -> Your apps -> Web app** (`</>`), register the app, and copy `projectId` and `apiKey`.
6. Put them in `.env` and rebuild, OR sign in as owner, open **Admin & Users -> Firebase connection**, paste
   Project ID and API key, and click **Connect & Test**. The app checks the connection, saves it in this browser,
   and reloads.

```
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_API_KEY=your-api-key
```

For other users' phones to send requests, the built app they open must also have the Firebase values. Put them in
`.env` before `npm run build`, or paste them once in Admin & Users on that device.

How it works:
- A new user taps **Request access**. The app saves a pending request in Firestore collection `access_requests`.
- The owner app reads that collection every 3 seconds and shows waiting users in **Admin & Users -> Access requests**
  on any device.
- **Allow** sets status `active` (and the chosen role). **Deny** or **Remove access** sets `blocked`. The user app reads
  its own request every 3 seconds, so the waiting screen opens by itself after Allow.
- Login and TMS data stay local to each browser as before. Only the request (name, email, role, status) is shared.

## Go live with Supabase (free plan)

Do these steps once. Do not skip step 2.

1. Go to https://supabase.com, sign in, and create a **New project** (free plan, no card).
   Pick any name (for example `tech-logistics63`), a database password, and a region near you.
2. Open **SQL Editor** in the left menu, click **New query**, paste the **whole** of
   `supabase/schema.sql`, and click **Run**. Wait until it says Success.
3. (Recommended) Open **Authentication → Providers → Email** and turn **OFF** *Confirm email*.
   Then a new user is signed in at once and sees the waiting screen. If you keep it ON, the user
   must click the confirmation link in the email from Supabase before signing in.
4. Open **Project Settings → API** and copy these two values:
   - **Project URL** (looks like `https://abcd.supabase.co`)
   - **anon public** key (the long `eyJ...` key). Never copy the `service_role` key here.
5. Put both values in the app:
   - In `source/` (or `tms/` in development), make a file named `.env` with:

```env
VITE_SUPABASE_URL=https://abcd.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
VITE_OWNER_EMAIL=dispatcher@techlogistics63.com
```

   The ALLOW / DO NOT ALLOW approval email needs one small server function (free) — see
   **Email approval (ALLOW / DO NOT ALLOW)** below. Do that after step 7.

   - Run `npm install` (first time) and `npm run build`. The built files go to `dist/`.
   - Upload `dist/index.html` and the whole `dist/assets/` folder to your GitHub Pages site (replace the old ones).
6. Open the site and click **Request access**. Sign up first with `dispatcher@techlogistics63.com`.
   That account becomes the active **Super Admin** owner.
7. Every other sign-up now waits as **pending**. Open **Admin & Users** as the owner: the request card
   appears on its own (the page checks for new requests every 5 seconds). Pick the role you want to give,
   then click **Allow**. The user's waiting screen opens by itself. **Deny** blocks the account.

All records (loads, carriers, trucks, drivers, documents, invoices, expenses, leads) are now saved in your
Supabase project, not on the users' phones. Every active user of the company works on the same company data,
and the owner sees all of it.

```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
VITE_OWNER_EMAIL=dispatcher@techlogistics63.com
```

Never put the service role key in this app. Only the public anon key is used.

## Email approval (ALLOW / DO NOT ALLOW)

New sign-up flow in Live Mode:

1. A person signs up with name, Gmail and password (and picks a requested role).
2. `profiles` row is saved with status `pending` by the database trigger. Nothing is granted yet.
3. The app calls the Supabase Edge Function `access-approval` (action `notify`) with the user's login token.
4. The function creates one random token (stored only as a SHA-256 hash, expires in 7 days) and emails
   `dispatcher@techlogistics63.com` with subject **New User Access Request – TECH LOGISTICS**:
   User Name, User Gmail, Signup Date & Time, Requested Role and the question
   "Should this person be allowed to access TECH LOGISTICS?", plus two buttons: **ALLOW** and **DO NOT ALLOW**.
5. The owner clicks **ALLOW** in Gmail: the function checks the token on the server and sets the same
   `profiles` row to `status = active` with the requested role. The user's waiting screen opens by itself.
   Clicking **DO NOT ALLOW** sets `status = blocked` (user cannot sign in to protected pages).
6. Each link works once and expires after 7 days. Invalid, used or expired links show a clear message and
   change nothing. Only one open link exists per pending user, so there are no duplicate emails.
7. **Admin & Users** works exactly as before. Allow/Deny/role changes there update the same `profiles` row,
   and an old email link stops working after the request is decided.

### One-time setup (free)

**A. Database** — existing projects: open **SQL Editor**, paste `supabase/migrations/20261217000001_email_approval.sql`
and Run, then paste `supabase/migrations/20261218000001_owner_only_admin.sql` and Run.
Fresh projects already get both from `schema.sql`.

**B. Email key (Resend, free, no card)**

1. Go to https://resend.com and sign up with `dispatcher@techlogistics63.com`.
2. Open **API Keys -> Create API Key** (Sending access) and copy the key (`re_...`).
3. Free plan gives 100 emails/day. With the default sender `onboarding@resend.dev`, Resend delivers only
   to your own account email — which is exactly the owner Gmail. No domain purchase is needed.

**C. Deploy the Edge Function** (from the `source/` or `tms/` folder, needs Node/npx once):

```bash
# copy the example secrets file and fill RESEND_API_KEY + APP_URL
cp supabase/.env.functions.example supabase/.env.functions

npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase secrets set --env-file supabase/.env.functions
npx supabase functions deploy access-approval --no-verify-jwt
```

`--no-verify-jwt` is required: it lets the Gmail link open without a login. The function still checks the
signed-in user for `notify` and the one-time token for `allow`/`deny`. The `service_role` key stays inside
Supabase and is never in the frontend.

**D. Secrets used by the function** (see `supabase/.env.functions.example`):

| Secret | Required | Meaning |
| --- | --- | --- |
| `RESEND_API_KEY` | Yes | Free Resend API key |
| `OWNER_EMAIL` | Yes | `dispatcher@techlogistics63.com` |
| `APP_URL` | No | Your site link shown on the result page |
| `MAIL_FROM` | No | Default `TECH LOGISTICS63 <onboarding@resend.dev>` |
| `TOKEN_TTL_DAYS` | No | Link expiry in days (default 7) |

### Test the email approval

1. Open your site, click **Request access**, sign up with a second Gmail (for example a friend's).
   Keep the waiting screen open.
2. Open `dispatcher@techlogistics63.com` Gmail. The email "New User Access Request – TECH LOGISTICS"
   arrives with **ALLOW** and **DO NOT ALLOW** buttons.
3. Click **ALLOW**. The browser shows "Access approved". Within 5 seconds the waiting screen opens into the app.
4. Click the same link again: it says "Link already used" and changes nothing.
5. Repeat with another test user and click **DO NOT ALLOW**: the page shows "Access rejected" and the
   account is blocked (sign-in shows "Access blocked").
6. Open **Admin & Users** as owner: both decisions are visible in the same list and activity log.

## Security notes

- Passwords are hashed with PBKDF2 (100,000 iterations, per-account salt). Legacy SHA-256 hashes are
  upgraded on the next successful login.
- Admin routes and actions are limited to the owner account (`dispatcher@techlogistics63.com`). The owner
  account cannot be blocked, demoted or deleted by anyone.
- All form input is rendered through React, which escapes HTML and prevents XSS. No `dangerouslySetInnerHTML`
  is used in the app.
- A Content Security Policy, frame-ancestors and content-type headers are set in `index.html`.
- Keep `.env` out of version control. Only public keys (Firebase apiKey, EmailJS public key) belong in the
  frontend; never put a Supabase service_role key in any `VITE_` variable.
- Firestore rules are scoped to `access_requests` and `otp_codes` only. No TMS data is stored in Firebase.
- Rate limiting: 3 wrong OTP codes lock that email for 30 minutes.

## Access control

New users request access, then the owner approves from the Gmail email or in Admin & Users. The owner
account (`dispatcher@techlogistics63.com`) is the only Super Admin. Admin roles are never given to
other users, and only the owner can open Admin & Users, approve or block users, or change roles.
Other roles: Dispatcher, Fleet Manager, Accounting Manager, Driver, Carrier User.
Rules are enforced in the UI and by row level security in Postgres. Drivers see only their own loads;
dispatchers with ticked carriers see only those carriers.

## Modules

Dashboard (date filters, KPI, charts, dispatcher and carrier performance), Loads (full CRUD, auto load ID,
duplicate, status flow, rate and profit calculator, calendar), Dispatch Board (truck, driver, conflicts,
reload planning, manual location), Carriers, Trucks, Drivers (CDL and medical expiry, settlement),
Brokers (terms, flags, history), Documents (PDF/JPG/PNG upload to a private bucket, missing POD alerts, e-sign),
Accounting (invoices, expenses, AR, AP, settlements, P&L), Tracking (manual updates), CRM (leads, follow-ups,
call and email history), AI Assistant (rate confirmation reader, RPM check, truck match, email drafts,
questions), Reports (10 report types, CSV and print/PDF), Admin (approval, roles, audit log), Settings.

## Look and feel

- The sidebar has a **Colour theme** panel: 16 ready colours, a **Mix** switch that changes the colour
every 4 seconds, and **Mix my colour** for any colour code. The picked colour changes buttons, tabs,
background and the background car photos. The choice is kept in the browser (`tl63_theme_v1`).
- The same panel opens from the palette icon in the top bar, so it also works on a phone.
- The background shows 8 luxury car photos from `public/cars/`. They change every 9 seconds and take
the theme colour. They are decoration only, not live vehicle data.
- The logo is `public/logo.webp` and shows in the sidebar, on the sign-in page and as the tab icon.

## Notes

- RPM = gross rate ÷ total miles (deadhead + loaded). Dispatch fee is a percentage of gross.
- AI features are local and rule based. Each result is labelled as a suggestion and needs a person to save it.
- ELD (Motive, Samsara) and QuickBooks are not connected. The UI explains what a server-side connector needs.
- Document and broker emails open your own mail app. No email service is charged.
- Without a server connection uploaded files are limited to 25 MB per file. Live files go to Supabase Storage.
- The Download / Install button appears when the app is opened from an https link or localhost. On iPhone use
  Share -> Add to Home Screen.

## Put it online (free)

1. Run `npm run build` in the source folder (`source/` in the zip). The built files go to `source/dist`.
2. Open https://app.netlify.com/drop and drag the `source/dist` folder onto the page.
3. Open the https link on the phone and use the Install app button.
4. For shared data across devices, set the Supabase keys in `.env` and build again before the upload.
