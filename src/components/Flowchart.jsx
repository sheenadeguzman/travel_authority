import React from 'react';
import { Link } from 'react-router-dom';
import { statusLabel } from '../constants.js';

const ORDER = ['applicant', 'loi', 'csdb', 'ielo', 'parallel_review', 'bot', 'purchasing', 'completed'];

function StageSvg({ stageKey, state }) {
  if (state === 'done') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    );
  }
  if (state === 'disapproved') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    );
  }
  if (state === 'revision') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }

  switch (stageKey) {
    case 'applicant':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
    case 'loi':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="12" y2="17" /></svg>;
    case 'csdb':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" /></svg>;
    case 'ielo':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>;
    case 'bot':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" /><line x1="9" y1="21" x2="9" y2="12" /><line x1="15" y1="21" x2="15" y2="12" /></svg>;
    case 'purchasing':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" /><path d="M13 5v2" /><path d="M13 17v2" /><path d="M13 11v2" /></svg>;
    default:
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></svg>;
  }
}

function ForkConnector({ side = 'split', state = 'neutral' }) {
  const cls = `rm-fork rm-fork-${state}`;
  if (side === 'split') {
    return (
      <svg className={cls} viewBox="0 0 36 124" fill="none" aria-hidden="true">
        <path d="M0 62 C18 62, 18 28, 36 28" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M0 62 C18 62, 18 96, 36 96" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="3" cy="62" r="3" />
      </svg>
    );
  }
  return (
    <svg className={cls} viewBox="0 0 36 124" fill="none" aria-hidden="true">
      <path d="M0 28 C18 28, 18 62, 36 62" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M0 96 C18 96, 18 62, 36 62" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="33" cy="62" r="3" />
    </svg>
  );
}

/**
 * Executive Horizontal Roadmap — Dashboard Overview
 */
export function OverviewFlowchart({ stageCounts = {}, acadPending = 0, iasPending = 0 }) {
  const before = [
    { key: 'applicant', num: '01', title: 'Applicant', sub: 'Intake' },
    { key: 'loi', num: '02', title: 'LOI', sub: 'Intent Review' },
    { key: 'csdb', num: '03', title: 'CSDB', sub: 'Assessment' },
    { key: 'ielo', num: '04', title: 'IELO', sub: 'Requirements' },
  ];
  const after = [
    { key: 'bot', num: '06', title: 'BOT', sub: 'Board Approval' },
    { key: 'purchasing', num: '07', title: 'Purchasing', sub: 'Travel Requirements' },
  ];
  const parallelTotal = Number(stageCounts.parallel_review || 0);
  const completedTotal = Number(stageCounts.completed || 0);

  return (
    <div className="rm-wrap">
      <div className="rm-track">
        {before.map((st) => {
          const cnt = Number(stageCounts[st.key] || 0);
          const state = cnt > 0 ? 'active' : 'neutral';
          return (
            <React.Fragment key={st.key}>
              <Link to={`/applications?stage=${st.key}`} className={`rm-node rm-${state}`}>
                <div className="rm-icon-ring">
                  <StageSvg stageKey={st.key} state={state} />
                </div>
                <div className="rm-card">
                  <span className="rm-step-tag">STEP {st.num}</span>
                  <div className="rm-title">{st.title}</div>
                  <div className="rm-sub">{st.sub}</div>
                  <div className={`rm-count ${cnt > 0 ? 'is-live' : ''}`}>
                    {cnt} {cnt === 1 ? 'record' : 'records'}
                  </div>
                </div>
              </Link>
              <div className={`rm-connector ${cnt > 0 ? 'is-active' : ''}`} />
            </React.Fragment>
          );
        })}

        {/* Parallel Split Lane: Acad Council + IAS */}
        <ForkConnector side="split" state={parallelTotal > 0 ? 'active' : 'neutral'} />
        <div className="rm-parallel">
          <div className="rm-parallel-head">STEP 05 &bull; PARALLEL APPROVAL</div>
          <Link to="/applications?stage=parallel_review" className={`rm-lane ${acadPending > 0 ? 'is-active' : ''}`}>
            <span className="rm-lane-dot" />
            <div className="rm-lane-body">
              <strong>Academic Council</strong>
              <span>{acadPending} pending</span>
            </div>
          </Link>
          <Link to="/applications?stage=parallel_review" className={`rm-lane ${iasPending > 0 ? 'is-active' : ''}`}>
            <span className="rm-lane-dot" />
            <div className="rm-lane-body">
              <strong>IAS Office</strong>
              <span>{iasPending} pending</span>
            </div>
          </Link>
          <div className="rm-parallel-foot">Both must approve → BOT</div>
        </div>
        <ForkConnector side="merge" state={parallelTotal > 0 ? 'active' : 'neutral'} />

        {after.map((st, idx) => {
          const cnt = Number(stageCounts[st.key] || 0);
          const state = cnt > 0 ? 'active' : 'neutral';
          return (
            <React.Fragment key={st.key}>
              <Link to={`/applications?stage=${st.key}`} className={`rm-node rm-${state}`}>
                <div className="rm-icon-ring">
                  <StageSvg stageKey={st.key} state={state} />
                </div>
                <div className="rm-card">
                  <span className="rm-step-tag">STEP {st.num}</span>
                  <div className="rm-title">{st.title}</div>
                  <div className="rm-sub">{st.sub}</div>
                  <div className={`rm-count ${cnt > 0 ? 'is-live' : ''}`}>
                    {cnt} {cnt === 1 ? 'record' : 'records'}
                  </div>
                </div>
              </Link>
              {idx < after.length - 1 && <div className={`rm-connector ${cnt > 0 ? 'is-active' : ''}`} />}
            </React.Fragment>
          );
        })}

        <div className={`rm-connector ${completedTotal > 0 ? 'is-done' : ''}`} />
        <Link to="/applications?stage=completed" className={`rm-node ${completedTotal > 0 ? 'rm-done' : 'rm-neutral'}`}>
          <div className="rm-icon-ring">
            <StageSvg stageKey="completed" state={completedTotal > 0 ? 'done' : 'neutral'} />
          </div>
          <div className="rm-card">
            <span className="rm-step-tag">FINAL</span>
            <div className="rm-title">Cleared</div>
            <div className="rm-sub">Travel Ready</div>
            <div className={`rm-count ${completedTotal > 0 ? 'is-done' : ''}`}>
              {completedTotal} done
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}

/**
 * Single Application — Executive Milestone Tracker
 */
export function ApplicationFlowchart({ app }) {
  const currentIdx = Math.max(0, ORDER.indexOf(app.current_stage));
  const isDisapproved = app.overall_status === 'disapproved';
  const isCompleted = app.current_stage === 'completed';

  const progressPct = isCompleted
    ? 100
    : Math.round((currentIdx / (ORDER.length - 1)) * 100);

  const nodeState = (key) => {
    const idx = ORDER.indexOf(key);
    if (isCompleted) return 'done';
    if (idx < currentIdx) return 'done';
    if (idx === currentIdx) {
      return isDisapproved ? 'disapproved' : (app.overall_status === 'for_revision' ? 'revision' : 'active');
    }
    return 'upcoming';
  };

  const lineState = (fromKey) => {
    const idx = ORDER.indexOf(fromKey);
    if (isCompleted || idx < currentIdx) return 'done';
    if (idx === currentIdx) return 'active';
    return 'upcoming';
  };

  const subState = (status) => {
    if (status === 'approved') return 'done';
    if (status === 'disapproved') return 'disapproved';
    if (status === 'returned') return 'revision';
    if (status === 'pending') return 'active';
    return 'upcoming';
  };

  const before = [
    { key: 'applicant', num: '01', title: 'Applicant', sub: 'Submitted' },
    { key: 'loi', num: '02', title: 'LOI', sub: 'Review' },
    { key: 'csdb', num: '03', title: 'CSDB', sub: statusLabel(app.csdb_status) },
    { key: 'ielo', num: '04', title: 'IELO', sub: 'Requirements' },
  ];
  const after = [
    { key: 'bot', num: '06', title: 'BOT', sub: statusLabel(app.bot_status) },
    { key: 'purchasing', num: '07', title: 'Purchasing', sub: statusLabel(app.purchasing_status) },
  ];

  const parallelState = nodeState('parallel_review');

  return (
    <div className="rm-wrap">
      <div className="cp-progress-header">
        <div className="cp-progress-meta">
          <strong>Application Progress</strong>
          <span>{isCompleted ? 'All stages cleared' : `Step ${Math.min(currentIdx + 1, 7)} of 7`}</span>
        </div>
        <div className={`cp-progress-pct ${isDisapproved ? 'is-red' : isCompleted ? 'is-green' : ''}`}>
          {progressPct}%
        </div>
      </div>
      <div className="cp-progress-bar">
        <div
          className={`cp-progress-fill ${isDisapproved ? 'is-red' : isCompleted ? 'is-green' : ''}`}
          style={{ width: `${Math.max(progressPct, isCompleted ? 100 : 6)}%` }}
        />
      </div>

      <div className="rm-track">
        {before.map((st) => {
          const state = nodeState(st.key);
          return (
            <React.Fragment key={st.key}>
              <div className={`rm-node rm-${state}`}>
                <div className="rm-icon-ring"><StageSvg stageKey={st.key} state={state} /></div>
                <div className="rm-card">
                  <span className="rm-step-tag">STEP {st.num}</span>
                  <div className="rm-title">{st.title}</div>
                  <div className="rm-sub">{st.sub}</div>
                </div>
              </div>
              <div className={`rm-connector is-${lineState(st.key)}`} />
            </React.Fragment>
          );
        })}

        <ForkConnector side="split" state={parallelState === 'done' ? 'done' : parallelState === 'active' ? 'active' : 'neutral'} />
        <div className="rm-parallel">
          <div className="rm-parallel-head">STEP 05 &bull; PARALLEL</div>
          <div className={`rm-lane state-${subState(app.acad_council_status)}`}>
            <span className="rm-lane-dot" />
            <div className="rm-lane-body">
              <strong>Academic Council</strong>
              <span>{statusLabel(app.acad_council_status)}</span>
            </div>
          </div>
          <div className={`rm-lane state-${subState(app.ias_status)}`}>
            <span className="rm-lane-dot" />
            <div className="rm-lane-body">
              <strong>IAS Office</strong>
              <span>{statusLabel(app.ias_status)}</span>
            </div>
          </div>
          <div className="rm-parallel-foot">Both must approve → BOT</div>
        </div>
        <ForkConnector side="merge" state={parallelState === 'done' ? 'done' : parallelState === 'active' ? 'active' : 'neutral'} />

        {after.map((st, idx) => {
          const state = nodeState(st.key);
          return (
            <React.Fragment key={st.key}>
              <div className={`rm-node rm-${state}`}>
                <div className="rm-icon-ring"><StageSvg stageKey={st.key} state={state} /></div>
                <div className="rm-card">
                  <span className="rm-step-tag">STEP {st.num}</span>
                  <div className="rm-title">{st.title}</div>
                  <div className="rm-sub">{st.sub}</div>
                </div>
              </div>
              {idx < after.length - 1 && <div className={`rm-connector is-${lineState(st.key)}`} />}
            </React.Fragment>
          );
        })}

        <div className={`rm-connector is-${isCompleted ? 'done' : 'upcoming'}`} />
        <div className={`rm-node rm-${isCompleted ? 'done' : 'upcoming'}`}>
          <div className="rm-icon-ring"><StageSvg stageKey="completed" state={isCompleted ? 'done' : 'upcoming'} /></div>
          <div className="rm-card">
            <span className="rm-step-tag">FINAL</span>
            <div className="rm-title">Cleared</div>
            <div className="rm-sub">{isCompleted ? 'Completed' : 'Travel Ready'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
