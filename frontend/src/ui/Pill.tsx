// Stage, status and late pills. Each shows a word, so colour is never the only signal (R21).

import { STAGE_LABELS, STATUS_LABELS, lateLabel, type Stage, type Status } from '../format';

export function StagePill({ stage }: { stage: Stage }) {
  return <span className={`pill pill-${stage}`}>{STAGE_LABELS[stage]}</span>;
}

export function StatusPill({ status }: { status: Status }) {
  return <span className={`pill pill-status-${status}`}>{STATUS_LABELS[status]}</span>;
}

/** The Late marker with the number of days late (R6). */
export function LatePill({ daysLate }: { daysLate: number }) {
  return <span className="pill pill-late">{lateLabel(daysLate)}</span>;
}
