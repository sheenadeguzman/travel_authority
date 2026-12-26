# Foreign Travel Authority Process Flow Dashboard (React `.jsx` + Node/Express + XAMPP MySQL)

React (`.jsx`) frontend + lightweight Node.js/Express backend API connected directly to **XAMPP MySQL**.

> **Why is there a `server/` folder?**
> React (`.jsx`) runs inside the browser, so it cannot connect directly to MySQL for security reasons. The small Express server in `server/index.js` bridges your `.jsx` dashboard to your XAMPP MySQL database (`travel_authority`).

## Step-by-Step: Connect to XAMPP MySQL & Run

### 1. Start XAMPP
Open **XAMPP Control Panel** and click **Start** on:
- **Apache** *(needed for phpMyAdmin)*
- **MySQL** *(your database)*

### 2. Import the Database in phpMyAdmin
1. Open `http://localhost/phpmyadmin` in your browser.
2. Click the **Import** tab at the top.
3. Click **Choose File** and select `database.sql` from this folder (`c:\xampp\htdocs\travel authority\database.sql`).
4. Click **Import** (or **Go**). You will see the new database `travel_authority` with 4 tables: `users`, `applications`, `application_documents`, and `application_logs`.

### 3. Check `.env` Database Settings
Open `.env` in this folder. Default XAMPP settings are already configured:
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=travel_authority
PORT=5000
```
*(Only edit `DB_PASSWORD` or `DB_PORT` if you changed them in XAMPP.)*

### 4. Install Packages (First Time Only)
Open a terminal inside `c:\xampp\htdocs\travel authority` and run:
```bash
npm install
```

### 5. Run the System
In the same terminal, run:
```bash
npm run dev
```
This starts **both**:
- **Backend API (XAMPP MySQL):** `http://localhost:5000` (health check: `http://localhost:5000/api/health`)
- **React `.jsx` Dashboard:** `http://localhost:5173`

Open **`http://localhost:5173`** in your browser!

## Default Login Accounts
Created automatically on first server start when `users` is empty:
- **Admin:** `admin` / `admin123`
- **Staff:** `staff` / `staff123`

## Applicant Portal (No Login Needed)
- Open **`http://localhost:5173/portal`**
- Try sample tracking code: **`FTA-2026-0002`** (currently at **IELO**, requesting uploaded requirements).
