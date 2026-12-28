export const WORKFLOW_STAGES = [
  { key: 'applicant', label: 'Applicant', desc: 'Foreign travel application encoded/submitted' },
  { key: 'loi', label: 'LOI', desc: 'Letter of Intent review' },
  { key: 'csdb', label: 'CSDB', desc: 'CSDB assessment (if approved, proceeds to IELO)' },
  { key: 'ielo', label: 'IELO', desc: 'IELO requests & checks uploaded requirements' },
  { key: 'parallel_review', label: 'Acad Council & IAS', desc: 'Forwarded separately to Acad Council & IAS (both must approve)' },
  { key: 'bot', label: 'BOT', desc: 'Board of Trustees approval' },
  { key: 'purchasing', label: 'Purchasing', desc: 'Purchasing of travel requirements after BOT approval' },
  { key: 'completed', label: 'Completed', desc: 'Process completed and cleared' },
];

export const STAGE_MAP = Object.fromEntries(WORKFLOW_STAGES.map((s) => [s.key, s]));

export const BSC_DEPARTMENTS = [
  'Information Technology Department',
  'Industrial Technology Department',
  'Teacher Education Department',
  'Hospitality and Tourism Management Department',
  'Agriculture and Fisheries Department',
  'Institute of Environmental Governance (IEG)',
  'Office of Internationalization and External Linkages (IELO)',
  'Office of the College President',
];

export const REQUIREMENT_GROUPS = [
  {
    id: 'general',
    title: 'Application for Foreign Travel Assessment Requirements',
    subtitle: 'For interested faculty member and/or College President and Officials for foreign travel.',
    items: [
      { key: 'invitation_letter', code: 'c.', label: 'Invitation letter', required: true, desc: 'Official invitation letter for the foreign travel.' },
      { key: 'request_letter', code: 'd.', label: 'Request letter (Faculty/researcher to the College President)', required: true, desc: 'Formal request letter addressed to the College President.' },
      { key: 'invitation_marginal_note', code: 'b-1.', label: 'Invitation letter (with marginal note)', required: true, indent: true, desc: 'Attachment to the request letter.' },
      { key: 're_entry_plan', code: 'b-2.', label: 'Re-Entry Plan', required: true, indent: true, desc: 'Attachment to the request letter.' },
      { key: 'itinerary_of_travel', code: 'b-3.', label: 'Itinerary of Travel', required: true, indent: true, desc: 'Attachment to the request letter.' },
      { key: 'supervisor_endorsement', code: 'e.', label: 'Endorsement from Authorized Personnel or Director or Immediate Supervisor', required: true, desc: 'Signed endorsement recommending the foreign travel.' },
      { key: 'evaluation_form_15', code: 'f.', label: 'Evaluation form on the necessity of foreign travel (IAS Form 15)', required: true, desc: 'Completed evaluation form assessing necessity of travel.' },
      { key: 'certification_necessity', code: 'g.', label: 'Certification of the necessity of foreign travel', required: true, desc: 'Official certification of travel necessity.' },
      { key: 'ched_ias_legitimacy_endorsement', code: 'h.', label: 'Endorsement after result from the Letter of Legitimacy from CHED-IAS', required: true, desc: 'Endorsement issued after CHED-IAS legitimacy review.' },
      { key: 'caf_budget_office', code: 'i.', label: 'Certification of Availability of Funds (from Budget Office)', required: true, desc: 'Budget Office certification confirming available funds. (Note: reflect the currency in Philippine Peso / PHP.)' },
    ],
  },
  {
    id: 'ias_submission',
    title: 'Documents to be Submitted to IAS (with Completed Form 15)',
    subtitle: 'After completing the assessment requirements above, submit the following to IAS.',
    items: [
      { key: 'ias_cover_letter', code: 'a.', label: 'Cover letter signed by the SUC President, VPAA, or IRO', required: true, desc: 'Transmittal cover letter signed by authorized official.' },
      { key: 'ias_form_15_annex_b', code: 'b.', label: 'Completed IAS Form 15 (Annex B)', required: true, desc: 'Download / reference link:', link: 'https://bit.ly/IASForm15AnnexB' },
      { key: 'ias_invitation_acceptance', code: 'c.', label: 'Invitation / Acceptance Letter', required: true, desc: 'Copy of invitation or acceptance letter for IAS.' },
      { key: 'ias_organizer_profile', code: 'd.', label: 'Profile or background information of the organizers', required: true, desc: 'Overview/profile of the host organization or organizers.' },
      { key: 'ias_event_background', code: 'e.', label: 'Background Information of the International Conference / Meeting', required: true, desc: 'Event details, scope, agenda, or program background.' },
    ],
  },
];

export const REQUIREMENT_CHECKLIST = REQUIREMENT_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, groupId: group.id, groupTitle: group.title }))
);

export function stageLabel(stage) {
  return STAGE_MAP[stage]?.label || stage?.replace(/_/g, ' ') || '—';
}

export function statusLabel(status) {
  const map = {
    not_sent: 'Not Sent',
    in_progress: 'In Progress',
    for_requirements: 'For Requirements',
    for_verification: 'For Verification',
    ready_to_forward: 'Ready to Forward',
    for_revision: 'For Revision',
    needs_revision: 'Needs Revision',
  };
  if (map[status]) return map[status];
  return String(status || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusBadgeClass(status) {
  if (['approved', 'completed', 'verified'].includes(status)) return 'badge-green';
  if (['pending', 'in_progress', 'submitted'].includes(status)) return 'badge-blue';
  if (status === 'for_requirements') return 'badge-amber';
  if (status === 'for_verification') return 'badge-indigo';
  if (status === 'ready_to_forward') return 'badge-teal';
  if (['for_revision', 'returned', 'needs_revision'].includes(status)) return 'badge-orange';
  if (status === 'disapproved') return 'badge-red';
  return 'badge-gray';
}

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/**
 * Turns flat rows from /api/requirements into grouped checklist structure.
 */
export function groupRequirements(rows = []) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.group_id)) {
      map.set(r.group_id, {
        id: r.group_id,
        title: r.group_title,
        subtitle:
          r.group_id === 'ias_submission'
            ? 'After completing the assessment requirements above, submit the following to IAS.'
            : 'For interested faculty member and/or College President and Officials for foreign travel.',
        items: [],
      });
    }
    map.get(r.group_id).items.push({
      id: r.id,
      key: r.item_key,
      code: r.code || '',
      label: r.label,
      desc: r.description || '',
      link: r.link_url || '',
      required: Boolean(r.is_required),
      indent: Boolean(r.is_indented),
    });
  }
  return Array.from(map.values());
}

/**
 * Returns { label, className } for travel date countdown.
 */
export function travelCountdown(startDate, currentStage) {
  if (!startDate || currentStage === 'completed') return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((start - now) / 86400000);
  const dayWord = (n) => (n === 1 ? 'day' : 'days');
  if (diffDays < 0) return { label: `Departed ${Math.abs(diffDays)} ${dayWord(Math.abs(diffDays))} ago`, className: 'badge-gray' };
  if (diffDays === 0) return { label: 'Departs today', className: 'badge-red' };
  if (diffDays <= 7) return { label: `${diffDays} ${dayWord(diffDays)} before departure`, className: 'badge-red' };
  if (diffDays <= 21) return { label: `${diffDays} ${dayWord(diffDays)} before departure`, className: 'badge-indigo' };
  return { label: `${diffDays} ${dayWord(diffDays)} before departure`, className: 'badge-teal' };
}

/**
 * Returns duration badge info based on days spent in the current stage.
 */
export function stageAgeBadge(days, currentStage, overallStatus) {
  if (currentStage === 'completed' || overallStatus === 'disapproved') return null;
  const d = Number(days || 0);
  const dayWord = d === 1 ? 'day' : 'days';
  if (d >= 10) return { label: `${d} ${dayWord} pending (delayed)`, className: 'badge-red' };
  if (d >= 5) return { label: `${d} ${dayWord} pending`, className: 'badge-amber' };
  return { label: d === 0 ? 'Updated today' : `${d} ${dayWord} pending`, className: 'badge-gray' };
}
