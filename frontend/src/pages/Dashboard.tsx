// The Dashboard (R17), as in mockup option D: four figures, the revenue line chart, the open
// pipeline by stage, the deals-won bars beside the funnel, then follow-ups and recent activity.
// The backend works out every figure; this page only shows them.
//
// The line and bar charts are Recharts. The stacked bar and the funnel are a few sized blocks, as
// in the mockup. Every chart has a text version for screen readers, and the drawn chart is hidden
// from them.

import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  keys,
  refreshAll,
  type DashboardData,
  type FollowUp,
  type TimelineEntry,
} from '../api';
import {
  STAGE_LABELS,
  entryLabel,
  followUpLabel,
  formatDate,
  formatMonth,
  formatMonthLong,
  formatTime,
  isoDate,
  money,
  moneyAxis,
  moneyWhole,
  plural,
  type Stage,
} from '../format';
import { useTheme } from '../theme';
import { Page, Status } from '../ui/AppShell';

/** The token behind each stage's colour (decision 8), for the sized blocks' inline styles. */
export const STAGE_COLOURS: Record<Stage, string> = {
  new: 'var(--stage-new)',
  qualified: 'var(--stage-qualified)',
  proposal: 'var(--stage-proposal)',
  negotiation: 'var(--stage-negotiation)',
  won: 'var(--stage-won)',
  lost: 'var(--stage-lost)',
};

// The tokens the Recharts charts use. Recharts writes colours as SVG attributes, which cannot read
// var(--…), so useChartColours() reads their values from the page (spec 4.8).
export const CHART_TOKENS = {
  line: '--sea-green',
  bar: '--cerulean',
  point: '--panel',
  tooltip: '--strong',
  tooltipText: '--on-strong',
  gridline: '--gridline',
  axis: '--ink',
} as const;

export type ChartColours = Record<keyof typeof CHART_TOKENS, string>;

/**
 * The light values of CHART_TOKENS, used only when the tokens cannot be read, as in unit tests,
 * where no CSS is loaded. A test checks that they match the light block of tokens.css.
 */
export const LIGHT_CHART_COLOURS: ChartColours = {
  line: '#06d6a0',
  bar: '#118ab2',
  point: '#ffffff',
  tooltip: '#073b4c',
  tooltipText: '#ffffff',
  gridline: '#cdd8db',
  axis: '#073b4c',
};

/** The chart colours from the page's tokens, in the current mode. */
export function readChartColours(): ChartColours {
  const style = window.getComputedStyle(document.documentElement);
  const entries = Object.entries(CHART_TOKENS).map(([role, token]) => {
    const value = style.getPropertyValue(token).trim();
    return [role, value || LIGHT_CHART_COLOURS[role as keyof ChartColours]];
  });
  return Object.fromEntries(entries) as ChartColours;
}

/** The chart colours, read again whenever the mode changes, so the charts redraw in it. */
export function useChartColours(): ChartColours {
  useTheme();
  return readChartColours();
}

function axisTick(colours: ChartColours) {
  return { fill: colours.axis, fontFamily: 'JetBrains Mono, monospace', fontSize: 12 };
}

export function DashboardPage() {
  const query = useQuery({ queryKey: keys.dashboard, queryFn: api.dashboard });
  return (
    <Page title="Dashboard" accent="How sales are going">
      <Status loading={query.isPending} error={query.error} />
      {query.data && <DashboardBody data={query.data} />}
    </Page>
  );
}

function DashboardBody({ data }: { data: DashboardData }) {
  return (
    <>
      <section className="panel hero" aria-label="Key figures">
        <Figure
          colour="var(--sea-green)"
          label="Revenue won"
          value={moneyWhole(data.revenue_won.value_cents ?? 0)}
          note="Last 12 months, USD"
        />
        <Figure
          colour="var(--cerulean)"
          label="Deals won"
          value={String(data.deals_won.count)}
          note="Last 12 months"
        />
        <Figure
          colour="var(--marigold)"
          label="Open pipeline"
          value={moneyWhole(data.open_pipeline.value_cents ?? 0)}
          note={`${plural(data.open_pipeline.count, 'open deal')}, USD`}
        />
        <Figure
          colour="var(--coral)"
          label="Expected revenue"
          value={moneyWhole(data.expected_revenue.value_cents ?? 0)}
          note="From open deals, USD"
        />
      </section>

      <div className="grid">
        <section className="panel c12" aria-labelledby="chart-revenue">
          <h2 id="chart-revenue">Revenue won by month, USD</h2>
          <p className="sub">The last 12 months, including this month</p>
          <RevenueChart months={data.months} />
        </section>
      </div>

      <div className="grid">
        <section className="panel c12" aria-labelledby="chart-pipeline">
          <h2 id="chart-pipeline">Open pipeline by stage, USD</h2>
          <p className="sub">Value of open deals, in stage order</p>
          <PipelineVisual stages={data.open_by_stage} />
        </section>
      </div>

      <div className="grid">
        <section className="panel c7" aria-labelledby="chart-won">
          <h2 id="chart-won">Deals won by month</h2>
          <p className="sub">Number of deals, the last 12 months</p>
          <DealsWonChart months={data.months} />
        </section>
        <section className="panel c5" aria-labelledby="chart-funnel">
          <h2 id="chart-funnel">Sales funnel</h2>
          <p className="sub">Deals now at each stage or further on</p>
          <Funnel steps={data.funnel} />
          <p className="note">Lost deals are not counted.</p>
        </section>
      </div>

      <div className="grid">
        <section className="panel c6" aria-labelledby="follow-ups">
          <h2 id="follow-ups">Follow-ups</h2>
          <p className="sub">Overdue, and due in the next 7 days</p>
          <FollowUps items={data.follow_ups} />
        </section>
        <section className="panel c6" aria-labelledby="recent">
          <h2 id="recent">Recent activity</h2>
          <p className="sub">The 10 newest activities and stage changes</p>
          <RecentActivity entries={data.recent} />
        </section>
      </div>
    </>
  );
}

function Figure({
  colour,
  label,
  value,
  note,
}: {
  colour: string;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div>
      <div className="lbl">
        <i className="dot" style={{ background: colour }} aria-hidden="true" />
        {label}
      </div>
      <div className="big">{value}</div>
      <div className="note">{note}</div>
    </div>
  );
}

function RevenueChart({ months }: { months: DashboardData['months'] }) {
  const rows = months.map((month) => ({
    label: formatMonth(month.month),
    revenue: month.revenue_cents,
  }));
  const ticks = roundTicks(Math.max(0, ...months.map((month) => month.revenue_cents)));
  const colours = useChartColours();
  const tick = axisTick(colours);
  return (
    <>
      <div className="chart-box" aria-hidden="true">
        <LineChart
          responsive
          style={{ width: '100%', height: 320 }}
          data={rows}
          margin={{ top: 12, right: 24, bottom: 4, left: 8 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} stroke={colours.gridline} />
          <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} dy={8} />
          <YAxis
            tickFormatter={moneyAxis}
            ticks={ticks}
            domain={[0, ticks[ticks.length - 1]]}
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={64}
          />
          <Tooltip
            formatter={(value) => [money(Number(value)), 'Revenue won']}
            contentStyle={{
              background: colours.tooltip,
              border: 0,
              borderRadius: 10,
              color: colours.tooltipText,
              fontFamily: 'Instrument Sans, sans-serif',
              fontSize: 13,
            }}
            labelStyle={{ color: colours.tooltipText, fontWeight: 600 }}
            itemStyle={{ color: colours.tooltipText }}
            cursor={{ stroke: colours.gridline }}
          />
          <Line
            type="linear"
            dataKey="revenue"
            stroke={colours.line}
            strokeWidth={3}
            dot={{ r: 5, fill: colours.point, stroke: colours.line, strokeWidth: 3 }}
            activeDot={{ r: 6, fill: colours.line, stroke: colours.point, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </div>
      <ChartTable
        caption="Revenue won by month, USD"
        headers={['Month', 'Revenue won']}
        rows={months.map((month) => [formatMonthLong(month.month), money(month.revenue_cents)])}
      />
    </>
  );
}

function DealsWonChart({ months }: { months: DashboardData['months'] }) {
  const rows = months.map((month) => ({
    label: formatMonth(month.month).slice(0, 3),
    won: month.deals_won,
  }));
  const colours = useChartColours();
  const tick = axisTick(colours);
  return (
    <>
      <div className="chart-box" aria-hidden="true">
        <BarChart
          responsive
          style={{ width: '100%', height: 300 }}
          data={rows}
          margin={{ top: 24, right: 8, bottom: 4, left: 0 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} stroke={colours.gridline} />
          <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} dy={8} />
          <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={32} />
          <Bar
            dataKey="won"
            fill={colours.bar}
            radius={[6, 6, 0, 0]}
            maxBarSize={30}
            isAnimationActive={false}
          >
            <LabelList dataKey="won" position="top" style={tick} />
          </Bar>
        </BarChart>
      </div>
      <ChartTable
        caption="Deals won by month"
        headers={['Month', 'Deals won']}
        rows={months.map((month) => [formatMonthLong(month.month), String(month.deals_won)])}
      />
    </>
  );
}

function PipelineVisual({ stages }: { stages: DashboardData['open_by_stage'] }) {
  const total = stages.reduce((sum, stage) => sum + stage.value_cents, 0);
  return (
    <>
      <div className="stack" aria-hidden="true">
        {total === 0 ? (
          <span style={{ flex: 1, background: 'var(--sea-mist)' }} />
        ) : (
          stages
            .filter((stage) => stage.value_cents > 0)
            .map((stage) => (
              <span
                key={stage.stage}
                style={{ flex: stage.value_cents, background: STAGE_COLOURS[stage.stage] }}
              />
            ))
        )}
      </div>
      <ul className="legrow">
        {stages.map((stage) => (
          <li key={stage.stage}>
            <i
              className="dot"
              style={{ background: STAGE_COLOURS[stage.stage] }}
              aria-hidden="true"
            />
            <span className="nm">{STAGE_LABELS[stage.stage]}</span>
            <span className="v">
              {money(stage.value_cents)}, {plural(stage.count, 'deal')}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Funnel({ steps }: { steps: DashboardData['funnel'] }) {
  const widest = Math.max(1, ...steps.map((step) => step.count));
  return (
    <ul aria-label="Deals at each stage or further on">
      {steps.map((step) => (
        <li key={step.stage} className="fun">
          <span>{STAGE_LABELS[step.stage]}</span>
          <div className="area" aria-hidden="true">
            <div
              className="bar"
              style={{
                width: `${(step.count / widest) * 100}%`,
                background: STAGE_COLOURS[step.stage],
              }}
            />
          </div>
          <span className="count">{step.count}</span>
        </li>
      ))}
    </ul>
  );
}

function FollowUps({ items }: { items: FollowUp[] }) {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState('');
  if (items.length === 0)
    return <p className="empty">No follow-ups are overdue or due in the next 7 days.</p>;
  async function markDone(item: FollowUp, box: HTMLInputElement) {
    setFailed('');
    try {
      await api.updateActivity(item.activity_id, { is_done: true });
    } catch {
      // Not saved: untick the box and say so, so the follow-up does not look done (R10).
      box.checked = false;
      setFailed(`"${item.description}" was not marked done. Try again.`);
      return;
    }
    await refreshAll(queryClient);
  }
  return (
    <>
      {failed && (
        <p className="form-error" role="alert">
          {failed}
        </p>
      )}
      <ul>
        {items.map((item) => {
          const path = `/${item.record_type === 'contact' ? 'contacts' : 'deals'}/${item.record_id}`;
          return (
            <li key={item.activity_id} className="item">
              <input
                type="checkbox"
                aria-label={`Mark done: ${item.description}`}
                onChange={(event) => markDone(item, event.currentTarget)}
              />
              <div>
                <div className="t">{item.description}</div>
                <div className="o">
                  <Link to={path}>{item.record_name}</Link>
                  {item.organization_name && item.organization_name !== item.record_name
                    ? `, ${item.organization_name}`
                    : ''}
                  , due {formatDate(item.follow_up_date)}
                </div>
              </div>
              <span className={`pill ${item.bucket === 'overdue' ? 'pill-over' : 'pill-soon'}`}>
                {followUpLabel(item.bucket, item.days)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function RecentActivity({ entries }: { entries: TimelineEntry[] }) {
  if (entries.length === 0) return <p className="empty">No activity yet.</p>;
  return (
    <ul>
      {entries.map((entry) => {
        const path = `/${entry.record_type === 'contact' ? 'contacts' : 'deals'}/${entry.record_id}`;
        return (
          <li key={`${entry.kind}-${entry.id}`} className="ev">
            <time className="time" dateTime={entry.at}>
              {formatDate(isoDate(new Date(entry.at)))}
              <br />
              {formatTime(entry.at)}
            </time>
            <i
              style={{
                background: entry.kind === 'activity' ? 'var(--cerulean)' : 'var(--marigold)',
              }}
              aria-hidden="true"
            />
            <div>
              <div className="t">{entryLabel(entry)}</div>
              <div className="o">
                <Link to={path}>{entry.record_name}</Link>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Axis ticks at round steps (1, 2, 2.5 or 5 times a power of ten), at most five steps. */
export function roundTicks(max: number): number[] {
  if (max <= 0) return [0, 2_500_000, 5_000_000, 7_500_000, 10_000_000];
  const power = 10 ** Math.floor(Math.log10(max / 5));
  const step = [1, 2, 2.5, 5, 10]
    .map((factor) => factor * power)
    .find((candidate) => Math.ceil(max / candidate) <= 5)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step);
}

/** The figures behind a chart, as a table a screen reader can read. */
function ChartTable({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: string[];
  rows: string[][];
}) {
  return (
    <table className="visually-hidden">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {headers.map((header) => (
            <th key={header} scope="col">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]}>
            {row.map((cell, index) =>
              index === 0 ? (
                <th key={index} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={index}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
