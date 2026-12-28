import pg from 'pg';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const { Pool, types } = pg;

// Return DATE columns as 'YYYY-MM-DD' strings (matching mysql2 / frontend expectations)
types.setTypeParser(1082, (val) => val);
// Return COUNT(*) / BIGINT as JS numbers when safe
types.setTypeParser(20, (val) => (val === null ? null : Number(val)));
// Return NUMERIC / DECIMAL as floats or strings (keep as string like mysql2 or number; frontend uses Number())
types.setTypeParser(1700, (val) => (val === null ? null : Number(val)));

const connectionString = process.env.DATABASE_URL || '';
const useSsl = process.env.DB_SSL === 'false'
  ? false
  : Boolean(connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

const pgPool = connectionString
  ? new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
    })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME || 'postgres',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      max: 10,
    });

/**
 * Converts `?` positional placeholders to Postgres `$1, $2, ...`
 * while skipping any `?` inside single-quoted SQL string literals.
 */
function toPgPlaceholders(sql) {
  let result = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      result += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Escaped single quote ''
        result += sql[i + 1];
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      result += `$${idx}`;
      idx += 1;
    } else {
      result += ch;
    }
  }
  return result;
}

/**
 * Drop-in compatibility wrapper returning `[rowsOrResult, meta]`
 * like mysql2/promise so route handlers remain clean and concise.
 * - For SELECT / RETURNING queries: returns `[rows, pgResult]`
 * - For INSERT / UPDATE / DELETE without RETURNING: returns `[{ affectedRows, rowCount, insertId }, pgResult]`
 */
export const pool = {
  async query(sql, params = []) {
    const pgSql = toPgPlaceholders(sql);
    const res = await pgPool.query(pgSql, params);
    const trimmed = pgSql.trim().toUpperCase();
    const isSelect = trimmed.startsWith('SELECT') || trimmed.startsWith('WITH');
    const hasReturning = /\bRETURNING\b/i.test(pgSql);
    if (isSelect || hasReturning) {
      const rows = res.rows;
      if (hasReturning && res.rows[0] && Object.prototype.hasOwnProperty.call(res.rows[0], 'id')) {
        rows.insertId = res.rows[0].id;
      }
      rows.affectedRows = res.rowCount ?? 0;
      return [rows, res];
    }
    return [{ affectedRows: res.rowCount ?? 0, rowCount: res.rowCount ?? 0, insertId: null }, res];
  },
  async end() {
    await pgPool.end();
  },
};

export const DEFAULT_REQUIREMENTS = [
  ['invitation_letter', 'general', 'Application for Foreign Travel Assessment Requirements', 'c.', 'Invitation letter', 'Official invitation letter for the foreign travel.', null, true, false, 10],
  ['request_letter', 'general', 'Application for Foreign Travel Assessment Requirements', 'd.', 'Request letter (Faculty/researcher to the College President)', 'Formal request letter addressed to the College President.', null, true, false, 20],
  ['invitation_marginal_note', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-1.', 'Invitation letter (with marginal note)', 'Attachment to the request letter.', null, true, true, 30],
  ['re_entry_plan', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-2.', 'Re-Entry Plan', 'Attachment to the request letter.', null, true, true, 40],
  ['itinerary_of_travel', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-3.', 'Itinerary of Travel', 'Attachment to the request letter.', null, true, true, 50],
  ['supervisor_endorsement', 'general', 'Application for Foreign Travel Assessment Requirements', 'e.', 'Endorsement from Authorized Personnel or Director or Immediate Supervisor', 'Signed endorsement recommending the foreign travel.', null, true, false, 60],
  ['evaluation_form_15', 'general', 'Application for Foreign Travel Assessment Requirements', 'f.', 'Evaluation form on the necessity of foreign travel (IAS Form 15)', 'Completed evaluation form assessing necessity of travel.', null, true, false, 70],
  ['certification_necessity', 'general', 'Application for Foreign Travel Assessment Requirements', 'g.', 'Certification of the necessity of foreign travel', 'Official certification of travel necessity.', null, true, false, 80],
  ['ched_ias_legitimacy_endorsement', 'general', 'Application for Foreign Travel Assessment Requirements', 'h.', 'Endorsement after result from the Letter of Legitimacy from CHED-IAS', 'Endorsement issued after CHED-IAS legitimacy review.', null, true, false, 90],
  ['caf_budget_office', 'general', 'Application for Foreign Travel Assessment Requirements', 'i.', 'Certification of Availability of Funds (from Budget Office)', 'Budget Office certification confirming available funds. (Note: reflect the currency in Philippine Peso / PHP.)', null, true, false, 100],
  ['ias_cover_letter', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'a.', 'Cover letter signed by the SUC President, VPAA, or IRO', 'Transmittal cover letter signed by authorized official.', null, true, false, 110],
  ['ias_form_15_annex_b', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'b.', 'Completed IAS Form 15 (Annex B)', 'Download / reference link:', 'https://bit.ly/IASForm15AnnexB', true, false, 120],
  ['ias_invitation_acceptance', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'c.', 'Invitation / Acceptance Letter', 'Copy of invitation or acceptance letter for IAS.', null, true, false, 130],
  ['ias_organizer_profile', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'd.', 'Profile or background information of the organizers', 'Overview/profile of the host organization or organizers.', null, true, false, 140],
  ['ias_event_background', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'e.', 'Background Information of the International Conference / Meeting', 'Event details, scope, agenda, or program background.', null, true, false, 150],
];

/**
 * Safely ensures tables and baseline data exist in Supabase PostgreSQL.
 * Safe to run repeatedly on startup without wiping any existing data.
 */
export async function ensureSchemaUpgrades() {
  // Check if schema was already applied via database.supabase.sql
  const [tableCheck] = await pool.query(
    `SELECT to_regclass('public.users') AS users_tbl`
  );
  if (!tableCheck[0]?.users_tbl) {
    throw new Error(
      'Database tables not found. Please run database.supabase.sql in your Supabase SQL Editor first.'
    );
  }

  // Ensure default office reviewer accounts exist (all required to change password on first login)
  const defaultReviewers = [
    { role: 'csdb', username: 'csdb', email: 'csdb@bsc.edu.ph', pass: 'csdb123', name: 'CSDB Reviewer', office: 'CSDB' },
    { role: 'acad_council', username: 'acadcouncil', email: 'acadcouncil@bsc.edu.ph', pass: 'acad123', name: 'Academic Council Reviewer', office: 'Academic Council' },
    { role: 'ias', username: 'ias', email: 'ias@bsc.edu.ph', pass: 'ias123', name: 'IAS Reviewer', office: 'IAS' },
    { role: 'bot', username: 'bot', email: 'bot@bsc.edu.ph', pass: 'bot123', name: 'BOT Reviewer', office: 'Board of Trustees (BOT)' },
  ];
  for (const rev of defaultReviewers) {
    const [rows] = await pool.query('SELECT COUNT(*)::int AS cnt FROM users WHERE role = ?', [rev.role]);
    if (Number(rows[0].cnt) === 0) {
      const hash = await bcrypt.hash(rev.pass, 10);
      await pool.query(
        `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password)
         VALUES (?, ?, ?, ?, ?, ?, TRUE, TRUE)
         ON CONFLICT (username) DO NOTHING`,
        [rev.name, rev.username, rev.email, hash, rev.role, rev.office]
      );
    }
  }

  // Seed default requirement items if table is empty
  const [reqRows] = await pool.query('SELECT COUNT(*)::int AS cnt FROM requirement_items');
  if (Number(reqRows[0].cnt) === 0) {
    for (const r of DEFAULT_REQUIREMENTS) {
      await pool.query(
        `INSERT INTO requirement_items
          (item_key, group_id, group_title, code, label, description, link_url, is_required, is_indented, sort_order, is_active)
         VALUES (?,?,?,?,?,?,?,?,?,?,TRUE)
         ON CONFLICT (item_key) DO NOTHING`,
        r
      );
    }
  }

  // Backfill stage_entered_at if null
  await pool.query('UPDATE applications SET stage_entered_at = updated_at WHERE stage_entered_at IS NULL');

  // Fix typo in IAS Form 15 link if present
  await pool.query(
    "UPDATE requirement_items SET link_url = 'https://bit.ly/IASForm15AnnexB' WHERE link_url = 'https://bit.ly?IASForm15AnnexB'"
  );

  // Backfill missing letter_received_at & letter_approved_at timestamps
  await pool.query(
    `UPDATE applications
     SET letter_received_at = COALESCE(letter_received_at, created_at)
     WHERE letter_received_at IS NULL`
  );
  await pool.query(
    `UPDATE applications
     SET letter_approved_at = COALESCE(letter_approved_at, requirements_requested_at, stage_entered_at, created_at)
     WHERE csdb_status = 'approved' AND letter_approved_at IS NULL`
  );
}

/**
 * Automatically seeds default Admin/Staff users and sample applications
 * the first time the Supabase PostgreSQL database is empty.
 */
export async function ensureSeedData() {
  // Fast path: if schema exists and users are already seeded, skip 10+ cold-start queries
  const [quickCheck] = await pool.query(
    `SELECT to_regclass('public.users') AS users_tbl`
  );
  if (!quickCheck[0]?.users_tbl) {
    throw new Error(
      'Database tables not found. Please run database.supabase.sql in your Supabase SQL Editor first.'
    );
  }
  const [existingUsers] = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM users`
  );
  if (Number(existingUsers[0].cnt) >= 6) {
    return;
  }

  await ensureSchemaUpgrades();

  const [adminCheck] = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM users WHERE role IN ('admin', 'staff')`
  );
  if (Number(adminCheck[0].cnt) > 0) return;

  const adminHash = await bcrypt.hash('admin123', 10);
  const staffHash = await bcrypt.hash('staff123', 10);

  const [adminRes] = await pool.query(
    `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password)
     VALUES (?, ?, ?, ?, 'admin', ?, TRUE, TRUE)
     ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username
     RETURNING id`,
    ['System Administrator', 'admin', 'admin@bsc.edu.ph', adminHash, 'IELO / Admin Office']
  );
  const [staffRes] = await pool.query(
    `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password)
     VALUES (?, ?, ?, ?, 'staff', ?, TRUE, TRUE)
     ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username
     RETURNING id`,
    ['IELO Staff Officer', 'staff', 'staff@bsc.edu.ph', staffHash, 'IELO']
  );

  const adminId = adminRes[0].id;
  const staffId = staffRes[0].id;

  const [appCheck] = await pool.query('SELECT COUNT(*)::int AS cnt FROM applications');
  if (Number(appCheck[0].cnt) > 0) return;

  const daysAgo = (d) => new Date(Date.now() - d * 86400000);
  const samples = [
    [
      'FTA-2026-0001', 'Dr. Maria Santos', 'm.santos@bsc.edu.ph',
      'Industrial Technology Department', 'Associate Professor',
      'Tokyo, Japan', 'Paper presentation on sustainable energy systems.',
      'International Conference on Renewable Engineering 2026',
      '2027-01-12', '2027-01-17', 85000.00, 'University Research Fund',
      'ielo', 'for_requirements', 'approved',
      daysAgo(11), null,
      'not_sent', null, null, null, null,
      'not_sent', null, null, null, null,
      'pending', 'pending', 'pending', null, 'not_due', null, daysAgo(7), staffId,
    ],
    [
      'FTA-2026-0002', 'Prof. Juan Dela Cruz', 'j.delacruz@bsc.edu.ph',
      'Teacher Education Department', 'Assistant Professor',
      'Bangkok, Thailand', 'Benchmarking visit and MOU coordination.',
      'ASEAN Higher Education Mobility Forum',
      '2027-02-03', '2027-02-07', 62000.00, 'Internationalization Grant',
      'ielo', 'for_requirements', 'approved',
      daysAgo(6), null,
      'not_sent', null, null, null, null,
      'not_sent', null, null, null, null,
      'pending', 'pending', 'pending', null, 'not_due', null, daysAgo(6), staffId,
    ],
    [
      'FTA-2026-0003', 'Dr. Elena Reyes', 'e.reyes@bsc.edu.ph',
      'Hospitality and Tourism Management Department', 'Professor III',
      'Singapore', 'Keynote lecture and research collaboration.',
      'Asia-Pacific Humanities Symposium',
      '2027-01-05', '2027-01-09', 74500.00, 'External Sponsor + University',
      'csdb', 'in_progress', 'pending',
      null, null,
      'not_sent', null, null, null, null,
      'not_sent', null, null, null, null,
      'pending', 'pending', 'pending', null, 'not_due', null, daysAgo(5), adminId,
    ],
    [
      'FTA-2026-0004', 'Mr. Carlo Mendoza', 'c.mendoza@bsc.edu.ph',
      'Information Technology Department', 'Instructor II',
      'Seoul, South Korea', 'AI curriculum training workshop.',
      'Global Tech Educators Bootcamp',
      '2027-03-08', '2027-03-13', 95000.00, 'Department Development Fund',
      'csdb', 'in_progress', 'pending',
      null, null,
      'not_sent', null, null, null, null,
      'not_sent', null, null, null, null,
      'pending', 'pending', 'pending', null, 'not_due', null, daysAgo(2), staffId,
    ],
    [
      'FTA-2026-0005', 'Dr. Liza Bautista', 'l.bautista@bsc.edu.ph',
      'Agriculture and Fisheries Department', 'Dean',
      'Kuala Lumpur, Malaysia', 'Accreditation partnership signing.',
      'Regional Health Sciences Summit',
      '2026-11-10', '2026-11-14', 68000.00, 'University Operating Fund',
      'ielo', 'for_requirements', 'approved',
      daysAgo(14), null,
      'not_sent', null, null, null, null,
      'not_sent', null, null, null, null,
      'pending', 'pending', 'pending', null, 'not_due', null, daysAgo(14), adminId,
    ],
  ];

  const insertedIds = {};
  for (const row of samples) {
    const [res] = await pool.query(
      `INSERT INTO applications (
        tracking_code, applicant_name, applicant_email, department, position,
        destination, purpose, event_title, start_date, end_date, estimated_budget,
        funding_source, current_stage, overall_status, csdb_status,
        requirements_requested_at, requirements_forwarded_at,
        acad_council_status, acad_council_remarks, acad_forwarded_at, acad_reference_no, acad_council_updated_at,
        ias_status, ias_remarks, ias_forwarded_at, ias_reference_no, ias_updated_at,
        bot_status, purchasing_status, ched_status, ched_reference_no,
        post_travel_status, post_travel_notes, stage_entered_at, created_by
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      RETURNING id`,
      row
    );
    insertedIds[row[0]] = res[0].id;
  }

  await pool.query(
    `INSERT INTO application_logs (application_id, user_id, actor_name, stage, action, remarks) VALUES
      (?, ?, 'CSDB Reviewer', 'csdb', 'Approved', 'CSDB approved travel request. Forwarded to IELO.'),
      (?, ?, 'IELO Staff Officer', 'ielo', 'Requirements Requested', 'Applicant notified to upload required travel documents.'),
      (?, ?, 'CSDB Reviewer', 'csdb', 'Approved', 'CSDB approved travel request. Forwarded to IELO.'),
      (?, ?, 'IELO Staff Officer', 'ielo', 'Requirements Requested', 'Applicant notified to upload required travel documents.'),
      (?, ?, 'IELO Staff Officer', 'ielo', 'Requirements Requested', 'Applicant notified to upload required travel documents.')`,
    [
      insertedIds['FTA-2026-0001'], staffId,
      insertedIds['FTA-2026-0001'], staffId,
      insertedIds['FTA-2026-0002'], staffId,
      insertedIds['FTA-2026-0002'], staffId,
      insertedIds['FTA-2026-0005'], adminId,
    ]
  );
  console.log('Seeded default Admin/Staff/Reviewer accounts and 5 sample applications.');
}
