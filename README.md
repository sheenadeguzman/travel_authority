# Foreign Travel Authority Process Flow Dashboard

React (`.jsx`) + Node.js/Express API powered by **Supabase PostgreSQL**, **Supabase Storage**, and deployed on **Vercel**.

## Features
- Role-based workflow: **Admin**, **Staff (IELO)**, **CSDB**, **Academic Council**, **IAS**, and **BOT**
- Public **Applicant Portal** (`/portal`) secured by Tracking Code + registered email
- **Direct-to-Supabase file uploads** (signed upload URLs, up to **10 MB**, bypassing Vercel's 4.5 MB serverless body limit)
- Individual document review (**Verify** / **Needs Revision** / **Delete**) & organized **ZIP export**
- Activity logs, CSV/Excel/JSON exports, and configurable requirements checklist
- Rate-limited login & portal lookup endpoints

## 1. Setup Supabase
1. Create a new project in [Supabase Dashboard](https://supabase.com/dashboard) (recommended region: **Southeast Asia (Singapore)**).
2. Open **SQL Editor** and run [`database.supabase.sql`](./database.supabase.sql).
   - Creates the 5 tables with **Row Level Security (RLS)** enabled and the private `travel-documents` Storage bucket.

## 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:

```env
DATABASE_URL=postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-or-secret-key
SUPABASE_STORAGE_BUCKET=travel-documents

PORT=5000
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret
APP_URL=http://localhost:5173
```

## 3. Run Locally
```bash
npm install
npm run dev
```
- **Frontend:** `http://localhost:5173`
- **API Server:** `http://localhost:5000` (health check: `/api/health`)

Default accounts are auto-seeded on first start when the database is empty:
- **Admin:** `admin` / `admin123`
- **Staff:** `staff` / `staff123`
- **Reviewers:** `csdb` / `csdb123`, `acadcouncil` / `acad123`, `ias` / `ias123`, `bot` / `bot123`

> **Production reminder:** Change all default passwords and remove sample applications before launching to real users.

## 4. Deploy to Vercel
1. Push your repository to GitHub (`.env` is ignored via `.gitignore`).
2. Import the repo in [Vercel](https://vercel.com/new) — `vercel.json` and `api/index.js` are already configured (`regions: ["sin1"]`).
3. Add your environment variables in Vercel (`NODE_ENV=production`, `APP_URL=https://<your-app>.vercel.app`, and `Secret` type for keys/passwords).
4. Deploy.
