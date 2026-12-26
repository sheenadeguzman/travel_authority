import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'travel_authority',
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

export const DEFAULT_REQUIREMENTS = [
  ['invitation_letter', 'general', 'Application for Foreign Travel Assessment Requirements', 'c.', 'Invitation letter', 'Official invitation letter for the foreign travel.', null, 1, 0, 10],
  ['request_letter', 'general', 'Application for Foreign Travel Assessment Requirements', 'd.', 'Request letter (Faculty/researcher to the University President)', 'Formal request letter addressed to the University President.', null, 1, 0, 20],
  ['invitation_marginal_note', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-1.', 'Invitation letter (with marginal note)', 'Attachment to the request letter.', null, 1, 1, 30],
  ['re_entry_plan', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-2.', 'Re-Entry Plan', 'Attachment to the request letter.', null, 1, 1, 40],
  ['itinerary_of_travel', 'general', 'Application for Foreign Travel Assessment Requirements', 'b-3.', 'Itinerary of Travel', 'Attachment to the request letter.', null, 1, 1, 50],
  ['supervisor_endorsement', 'general', 'Application for Foreign Travel Assessment Requirements', 'e.', 'Endorsement from Authorized Personnel or Director or Immediate Supervisor', 'Signed endorsement recommending the foreign travel.', null, 1, 0, 60],
  ['evaluation_form_15', 'general', 'Application for Foreign Travel Assessment Requirements', 'f.', 'Evaluation from on the necessity of foreign travel (IAS Form 15)', 'Completed evaluation from assessing necessity of travel.', null, 1, 0, 70],
  ['certification_necessity', 'general', 'Application for Foreign Travel Assessment Requirements', 'g.', 'Certification of the necessity of foreign travel', 'Official certification of travel necessity.', null, 1, 0, 80],
  ['ched_ias_legitimacy_endorsement', 'general', 'Application for Foreign Travel Assessment Requirements', 'h.', 'Endorsement after result from the Letter of Legitimacy from CHED-IAS', 'Endorsement issued after CHED-IAS legitimacy review.', null, 1, 0, 90],
  ['caf_budget_office', 'general', 'Application for Foreign Travel Assessment Requirements', 'i.', 'Certification of Availability of Funds (from Budget Office)', 'Budget Office certification confirming available funds.', null, 1, 0, 100],
  ['ias_cover_letter', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'a.', 'Cover letter signed by the SUC President, VPAA, or IRO', 'Transmittal cover letter signed by authorized official.', null, 1, 0, 110],
  ['ias_form_15_annex_b', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'b.', 'Completed IAS Form 15 (Annex B)', 'Download / reference link:', 'https://bit.ly/IASForm15AnnexB', 1, 0, 120],
  ['ias_invitation_acceptance', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'c.', 'Invitation / Acceptance Letter', 'Copy of invitation or acceptance letter for IAS.', null, 1, 0, 130],
  ['ias_organizer_profile', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'd.', 'Profile or background information of the organizer', 'Overview/profile of the host organization or organizer.', null, 1, 0, 140],
  ['ias_event_background', 'ias_submission', 'Documents to be Submitted to IAS (with Completed Form 15)', 'e.', 'Background Information of the International Conference / Meeting', 'Event details, scope, agenda, or program background.', null, 1, 0, 150],
];

async function ensureColumn(table, column, definition) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (Number(rows[0].cnt) === 0) {
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  }
}

/**
 * Safely upgrades existing XAMPP databases without wiping any data.
 */
export async function ensureSchemaUpgrades() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`requirement_items\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`item_key\` VARCHAR(64) NOT NULL UNIQUE,
      \`group_id\` VARCHAR(40) NOT NULL DEFAULT 'general',
      \`group_title\` VARCHAR(180) NOT NULL,
      \`code\` VARCHAR(16) NOT NULL DEFAULT '',
      \`label\` VARCHAR(255) NOT NULL,
      \`description\` VARCHAR(255) NULL,
      \`link_url\` VARCHAR(255) NULL,
      \`is_required\` TINYINT(1) NOT NULL DEFAULT 1,
      \`is_indented\` TINYINT(1) NOT NULL DEFAULT 0,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`sort_order\` INT NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB
  `);

  await ensureColumn('applications', 'acad_forwarded_at', 'DATETIME NULL AFTER `acad_council_remarks`');
  await ensureColumn('applications', 'acad_reference_no', 'VARCHAR(100) NULL AFTER `acad_forwarded_at`');
  await ensureColumn('applications', 'ias_forwarded_at', 'DATETIME NULL AFTER `ias_remarks`');
  await ensureColumn('applications', 'ias_reference_no', 'VARCHAR(100) NULL AFTER `ias_forwarded_at`');
  await ensureColumn('applications', 'post_travel_status', "ENUM('not_due','pending','submitted','cleared') NOT NULL DEFAULT 'not_due' AFTER `ched_reference_no`");
  await ensureColumn('applications', 'post_travel_notes', 'TEXT NULL AFTER `post_travel_status`');
  await ensureColumn('applications', 'letter_received_at', 'DATETIME NULL AFTER `post_travel_notes`');
  await ensureColumn('applications', 'letter_approved_at', 'DATETIME NULL AFTER `letter_received_at`');
  await ensureColumn('applications', 'stage_entered_at', 'DATETIME NULL AFTER `letter_approved_at`');
  await ensureColumn('users', 'must_change_password', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_active`');

  // Ensure users.role supports reviewer office roles (CSDB, Academic Council, IAS, BOT)
  await pool.query("ALTER TABLE `users` MODIFY COLUMN `role` ENUM('admin', 'staff', 'csdb', 'acad_council', 'ias', 'bot') NOT NULL DEFAULT 'staff'");
  await pool.query("ALTER TABLE `application_documents` MODIFY COLUMN `uploaded_by_type` ENUM('applicant', 'staff', 'admin', 'csdb', 'acad_council', 'ias', 'bot') NOT NULL DEFAULT 'applicant'");

  // Ensure default office reviewer accounts exist (all required to change password on first login)
  const defaultReviewers = [
    { role: 'csdb', username: 'csdb', email: 'csdb@bsc.edu.ph', pass: 'csdb123', name: 'CSDB Reviewer', office: 'CSDB' },
    { role: 'acad_council', username: 'acadcouncil', email: 'acadcouncil@bsc.edu.ph', pass: 'acad123', name: 'Academic Council Reviewer', office: 'Academic Council' },
    { role: 'ias', username: 'ias', email: 'ias@bsc.edu.ph', pass: 'ias123', name: 'IAS Reviewer', office: 'IAS' },
    { role: 'bot', username: 'bot', email: 'bot@bsc.edu.ph', pass: 'bot123', name: 'BOT Reviewer', office: 'Board of Trustees (BOT)' },
  ];
  for (const rev of defaultReviewers) {
    const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM users WHERE role = ?', [rev.role]);
    if (Number(cnt) === 0) {
      const hash = await bcrypt.hash(rev.pass, 10);
      await pool.query(
        `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1)`,
        [rev.name, rev.username, rev.email, hash, rev.role, rev.office]
      );
    }
  }

  // Seed default requirement items if table is empty
  const [[{ cnt: reqCount }]] = await pool.query('SELECT COUNT(*) AS cnt FROM requirement_items');
  if (reqCount === 0) {
    for (const r of DEFAULT_REQUIREMENTS) {
      await pool.query(
        `INSERT INTO requirement_items
          (item_key, group_id, group_title, code, label, description, link_url, is_required, is_indented, sort_order, is_active)
         VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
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

  // Replace legacy generic sample college names with real Batanes State College departments
  const deptReplacements = [
    ['College of Engineering', 'Industrial Technology Department'],
    ['College of Education', 'Teacher Education Department'],
    ['College of Arts and Sciences', 'Hospitality and Tourism Management Department'],
    ['College of Information Technology', 'Information Technology Department'],
    ['College of Nursing', 'Agriculture and Fisheries Department'],
  ];
  for (const [oldName, newName] of deptReplacements) {
    await pool.query('UPDATE applications SET department = ? WHERE department = ?', [newName, oldName]);
  }

  // Enforce strict data accuracy: move any sample/existing application past Step 4 (IELO)
  // back to IELO if it does not actually have all active required documents uploaded.
  const [[{ reqTotal }]] = await pool.query(
    'SELECT COUNT(*) AS reqTotal FROM requirement_items WHERE is_active = 1 AND is_required = 1'
  );
  if (Number(reqTotal) > 0) {
    const [pastIelo] = await pool.query(
      `SELECT id FROM applications
       WHERE current_stage IN ('parallel_review', 'bot', 'purchasing', 'ched', 'completed')`
    );
    for (const row of pastIelo) {
      const [[{ uploadedReq }]] = await pool.query(
        `SELECT COUNT(DISTINCT d.requirement_key) AS uploadedReq
         FROM application_documents d
         INNER JOIN requirement_items r ON r.item_key = d.requirement_key
         WHERE d.application_id = ? AND r.is_active = 1 AND r.is_required = 1`,
        [row.id]
      );
      if (Number(uploadedReq) < Number(reqTotal)) {
        await pool.query(
          `UPDATE applications
           SET current_stage = 'ielo',
               overall_status = 'for_requirements',
               acad_council_status = 'not_sent',
               acad_forwarded_at = NULL,
               acad_council_remarks = NULL,
               acad_council_updated_at = NULL,
               ias_status = 'not_sent',
               ias_forwarded_at = NULL,
               ias_remarks = NULL,
               ias_updated_at = NULL,
               bot_status = 'pending',
               purchasing_status = 'pending',
               post_travel_status = 'not_due',
               requirements_forwarded_at = NULL
           WHERE id = ?`,
          [row.id]
        );
      }
    }
  }

  // Also remove stale future-stage sample logs for applications currently at Step 4 (IELO)
  await pool.query(
    `DELETE l FROM application_logs l
     INNER JOIN applications a ON a.id = l.application_id
     WHERE a.current_stage = 'ielo'
       AND l.stage IN ('parallel_review', 'acad_council', 'ias', 'bot', 'purchasing', 'ched', 'completed')`
  );

  // Backfill accurate baseline logs for any Step 4+ application left with no logs
  const [loglessApps] = await pool.query(
    `SELECT a.id, a.csdb_status, a.created_at, a.letter_approved_at, a.requirements_requested_at, a.stage_entered_at
     FROM applications a
     LEFT JOIN application_logs l ON l.application_id = a.id
     WHERE a.current_stage = 'ielo'
     GROUP BY a.id
     HAVING COUNT(l.id) = 0`
  );
  for (const app of loglessApps) {
    const approvedAt = app.letter_approved_at || app.requirements_requested_at || app.stage_entered_at || app.created_at || new Date();
    const reqAt = app.requirements_requested_at || app.stage_entered_at || approvedAt;
    if (app.csdb_status === 'approved') {
      await pool.query(
        `INSERT INTO application_logs (application_id, user_id, actor_name, stage, action, remarks, created_at)
         VALUES (?, NULL, 'CSDB Reviewer', 'csdb', 'Approved', 'CSDB approved the travel request. Forwarded to IELO.', ?)`,
        [app.id, approvedAt]
      );
    }
    await pool.query(
      `INSERT INTO application_logs (application_id, user_id, actor_name, stage, action, remarks, created_at)
       VALUES (?, NULL, 'IELO Staff Officer', 'ielo', 'Requirements Requested', 'Applicant notified to upload required travel documents.', ?)`,
      [app.id, reqAt]
    );
  }

  // Rename legacy "IRO Staff Officer" and "IRO / Admin Office" to IELO in existing DB
  await pool.query("UPDATE users SET full_name = 'IELO Staff Officer', office = 'IELO' WHERE full_name = 'IRO Staff Officer'");
  await pool.query("UPDATE users SET office = 'IELO / Admin Office' WHERE office = 'IRO / Admin Office'");
  await pool.query("UPDATE users SET office = 'IELO' WHERE office IN ('IRO', 'IRO / IELO')");
  await pool.query("UPDATE application_logs SET actor_name = 'IELO Staff Officer' WHERE actor_name = 'IRO Staff Officer'");

  // Expand overall_status ENUM to include 'for_verification' and 'ready_to_forward'
  await pool.query(
    `ALTER TABLE applications MODIFY COLUMN overall_status ENUM(
      'in_progress',
      'for_requirements',
      'for_verification',
      'ready_to_forward',
      'for_revision',
      'disapproved',
      'completed'
    ) NOT NULL DEFAULT 'in_progress'`
  );

  // Sync Step 4 (IELO) status based on uploaded & verified required documents
  const [[{ reqTotal: ieloReqTotal }]] = await pool.query(
    `SELECT COUNT(*) AS reqTotal FROM requirement_items WHERE is_active = 1 AND is_required = 1`
  );
  if (Number(ieloReqTotal) > 0) {
    const [ieloApps] = await pool.query(
      `SELECT id, overall_status FROM applications WHERE current_stage = 'ielo' AND overall_status <> 'disapproved'`
    );
    for (const row of ieloApps) {
      const [[{ uploadedReq }]] = await pool.query(
        `SELECT COUNT(DISTINCT d.requirement_key) AS uploadedReq
         FROM application_documents d
         INNER JOIN requirement_items r ON r.item_key = d.requirement_key
         WHERE d.application_id = ? AND r.is_active = 1 AND r.is_required = 1`,
        [row.id]
      );
      const [[{ verifiedReq }]] = await pool.query(
        `SELECT COUNT(DISTINCT d.requirement_key) AS verifiedReq
         FROM application_documents d
         INNER JOIN requirement_items r ON r.item_key = d.requirement_key
         WHERE d.application_id = ? AND r.is_active = 1 AND r.is_required = 1 AND d.doc_status = 'verified'`,
        [row.id]
      );
      const [[{ revCount }]] = await pool.query(
        `SELECT COUNT(*) AS revCount
         FROM application_documents
         WHERE application_id = ? AND requirement_key <> 'letter_update' AND doc_status = 'needs_revision'`,
        [row.id]
      );

      let nextStatus = 'for_requirements';
      if (Number(revCount) > 0) {
        nextStatus = 'for_revision';
      } else if (Number(verifiedReq) >= Number(ieloReqTotal)) {
        nextStatus = 'ready_to_forward';
      } else if (Number(uploadedReq) >= Number(ieloReqTotal)) {
        nextStatus = 'for_verification';
      }
      if (row.overall_status !== nextStatus) {
        await pool.query(`UPDATE applications SET overall_status = ? WHERE id = ?`, [nextStatus, row.id]);
      }
    }
  }

  // Backfill missing letter_received_at & letter_approved_at timestamps for existing/sample records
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
 * the first time the MySQL database is empty.
 */
export async function ensureSeedData() {
  await ensureSchemaUpgrades();

  const [[{ cnt: userCount }]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
  if (userCount > 0) return;

  const adminHash = await bcrypt.hash('admin123', 10);
  const staffHash = await bcrypt.hash('staff123', 10);

  const [adminRes] = await pool.query(
    `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active)
     VALUES (?, ?, ?, ?, 'admin', ?, 1)`,
    ['System Administrator', 'admin', 'admin@bsc.edu.ph', adminHash, 'IELO / Admin Office']
  );
  const [staffRes] = await pool.query(
    `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active)
     VALUES (?, ?, ?, ?, 'staff', ?, 1)`,
    ['IELO Staff Officer', 'staff', 'staff@bsc.edu.ph', staffHash, 'IELO']
  );

  const adminId = adminRes.insertId;
  const staffId = staffRes.insertId;

  const [[{ cnt: appCount }]] = await pool.query('SELECT COUNT(*) AS cnt FROM applications');
  if (appCount > 0) return;

  const daysAgo = (d) => new Date(Date.now() - d * 86400000);
  const samples = [
    [
      'FTA-2026-0001', 'Dr. Maria Santos', 'm.santos@bsc.edu.ph',
      'Industrial Technology Department', 'Associate Professor',
      'Tokyo, Japan', 'Paper presentation on sustainable energy systems.',
      'International Conference on Renewable Engineering 2026',
      '2027-01-12', '2027-01-17', 85000.00, 'University Research Fund',
      'parallel_review', 'in_progress', 'approved',
      daysAgo(11), daysAgo(7),
      'approved', 'Endorsed by Academic Council.', daysAgo(7), 'AC-2026-104', daysAgo(2),
      'pending', 'Under IAS compliance review.', daysAgo(7), 'IAS-2026-088', null,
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
      'bot', 'in_progress', 'approved',
      daysAgo(15), daysAgo(12),
      'approved', 'Cleared with full endorsement.', daysAgo(12), 'AC-2026-099', daysAgo(6),
      'approved', 'Cleared by IAS.', daysAgo(12), 'IAS-2026-079', daysAgo(5),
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
      'completed', 'completed', 'approved',
      daysAgo(45), daysAgo(40),
      'approved', 'Approved unanimously.', daysAgo(40), 'AC-2026-071', daysAgo(35),
      'approved', 'All international docs verified.', daysAgo(40), 'IAS-2026-052', daysAgo(34),
      'approved', 'completed', 'approved', 'CHED-FTA-2026-019', 'pending', 'Awaiting Re-Entry Plan & post-travel report.', daysAgo(30), adminId,
    ],
  ];

  for (const row of samples) {
    await pool.query(
      `INSERT INTO applications (
        tracking_code, applicant_name, applicant_email, department, position,
        destination, purpose, event_title, start_date, end_date, estimated_budget,
        funding_source, current_stage, overall_status, csdb_status,
        requirements_requested_at, requirements_forwarded_at,
        acad_council_status, acad_council_remarks, acad_forwarded_at, acad_reference_no, acad_council_updated_at,
        ias_status, ias_remarks, ias_forwarded_at, ias_reference_no, ias_updated_at,
        bot_status, purchasing_status, ched_status, ched_reference_no,
        post_travel_status, post_travel_notes, stage_entered_at, created_by
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      row
    );
  }

  await pool.query(
    `INSERT INTO application_logs (application_id, user_id, actor_name, stage, action, remarks) VALUES
      (1, ?, 'IELO Staff Officer', 'csdb', 'Approved', 'CSDB approved travel request. Forwarded to IELO.'),
      (1, ?, 'IELO Staff Officer', 'parallel_review', 'Forwarded to Acad Council & IAS', 'Requirements sent separately to both offices.'),
      (1, ?, 'System Administrator', 'acad_council', 'Approved', 'Academic Council endorsed the paper presentation.'),
      (2, ?, 'IELO Staff Officer', 'ielo', 'Requirements Requested', 'Applicant notified to upload required travel documents.'),
      (3, ?, 'System Administrator', 'bot', 'Ready for BOT', 'Both Academic Council and IAS approved.'),
      (5, ?, 'System Administrator', 'ched', 'Approved', 'CHED travel authority issued (CHED-FTA-2026-019).')`,
    [staffId, staffId, adminId, staffId, adminId, adminId]
  );
  console.log('Seeded default Admin/Staff accounts and 5 sample applications.');
}
