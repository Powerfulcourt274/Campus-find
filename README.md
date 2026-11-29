[CampusFind-README.md](https://github.com/user-attachments/files/35575316/CampusFind-README.md)
# CampusFind

**A campus lost-and-found website for reporting misplaced belongings, browsing item listings, and helping return items to their owners.**

CampusFind is a lightweight web project built with plain HTML, CSS, and JavaScript. Supabase provides cloud authentication, database records, and photo storage. A Supabase Edge Function connects to Google Gemini to suggest item details from uploaded photographs.

> CampusFind is a student project, not an official university lost-and-found service. Sample listings are illustrative examples, not real campus reports.

## Features

- Report lost and found items with a name, category, description, location, date, and photo.
- Sign up and sign in using email/password, six-digit email OTP, or Google through Supabase Auth.
- Restrict accounts to verified `@gmail.com` addresses.
- Browse, search, filter by category or Lost/Found status, and sort listings by date.
- View item details and available reporter contact information.
- Edit or delete reports owned by the signed-in user.
- Upload photographs to Supabase Storage.
- Use Gemini photo recognition to suggest an item name, category, and description. Users review suggestions before applying them.
- Responsive layout for desktop and mobile.

## Technology

- **Frontend:** HTML5, CSS3, JavaScript
- **Authentication:** Supabase Auth (email/password, email OTP, Google OAuth)
- **Database:** Supabase PostgreSQL with Row Level Security
- **Image storage:** Supabase Storage
- **AI recognition:** Google Gemini through a Supabase Edge Function

## Project structure

```text
CampusFind/
├── index.html
├── style.css
├── script.js
├── supabase-config.js
├── supabase-setup.sql
├── assets/
│   ├── campusfind-mark.svg
│   └── favicon.svg
└── supabase/
    └── functions/
        └── recognize-item/
            └── index.ts
```

## Setup

### 1. Configure Supabase

Create a project in the [Supabase Dashboard](https://supabase.com/dashboard). In `supabase-config.js`, replace the placeholders:

```javascript
window.CAMPUSFIND_CONFIG = {
  supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY",
  requiredEmailDomain: "gmail.com",
  storageBucket: "report-photos"
};
```

Use the project's URL and publishable key (or legacy `anon` key). Never use a `service_role` or secret key in browser JavaScript.

### 2. Set up the database

In Supabase, open **SQL Editor**, create a query, paste the complete contents of `supabase-setup.sql`, and run it. The script creates the `reports` and `report_contacts` tables, the `report-photos` bucket, a verified-Gmail helper function, and Row Level Security policies.

The current policies make item listings and their photos publicly readable. Reporter contact information is stored separately and can be read by authenticated, verified Gmail users. Only verified Gmail users can create, edit, or delete reports and upload photos; owners can change or delete only their own reports.

### 3. Configure authentication

In **Authentication → Sign In / Providers**:

- Enable the Email provider and keep **Confirm email** enabled.
- For six-digit codes, make sure the relevant email OTP template contains `{{ .Token }}`.
- Configure custom SMTP in **Authentication → Emails → SMTP Settings** if needed for wider email delivery. SMTP credentials stay in Supabase, not in this repository.
- To enable Google sign-in, configure the Google Client ID and Client Secret in Supabase. Add the callback URL shown by Supabase to the Google OAuth client's **Authorized redirect URIs**.
- Add the local and deployed website URLs to Supabase **Authentication → URL Configuration → Redirect URLs**. Add the website origin to Google's **Authorized JavaScript origins**.

### 4. Deploy Gemini photo recognition

The Gemini key must remain in Supabase and must not be added to `script.js` or `supabase-config.js`.

1. In Supabase, open **Edge Functions → Deploy a new function → Via Editor**.
2. Name the function exactly `recognize-item`.
3. Paste the complete contents of `supabase/functions/recognize-item/index.ts` and deploy it. Keep JWT verification enabled.
4. In **Edge Function Secrets**, add `GEMINI_API_KEY` with your Google AI Studio API key.
5. Optionally add `GEMINI_VISION_MODEL` to override the model configured by the function.

The function checks that the request belongs to a signed-in, verified Gmail user before calling Gemini. AI suggestions can be wrong; users must review them before applying them to a report.

### 5. Run and host the website

For local development, open the project folder in VS Code and use a static preview tool such as Live Server on `index.html`. Live Server is only for local development; it is not required for the deployed website.

To make the site available online, deploy the project root to a static hosting provider such as [Vercel](https://vercel.com/). The website files are hosted there, while Supabase continues to provide authentication, database, storage, and the AI function. After deployment, add the deployed URL to Supabase's allowed redirect URLs and Google's authorized JavaScript origins.

## Security and data notes

- `supabase-config.js` contains only the Supabase URL and browser publishable/anon key.
- Keep Google Client Secrets and Gmail SMTP credentials in Supabase Auth settings.
- Keep `GEMINI_API_KEY` in Supabase Edge Function Secrets.
- Never commit passwords, API secrets, service-role keys, or private credentials to GitHub. Rotate any credential that has been exposed.
- Listing details and item photographs are public. Reporter contact records are kept separately and protected by database policies.
- Photos selected for AI recognition are sent to Google Gemini through the Supabase Edge Function.
- Sample listings and their photographs are demonstration content, not current campus reports.

## GitHub repository description

A campus lost-and-found web app built with HTML, CSS and JavaScript, using Supabase for authentication, cloud database and photo storage, with Gemini AI assistance for identifying and categorising item photos.

**Suggested topics:** `html` `css` `javascript` `supabase` `google-gemini` `lost-and-found` `web-app` `student-project`
