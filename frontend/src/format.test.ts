import { describe, expect, it } from 'vitest';
import {
  addDays,
  entryLabel,
  expectedRevenueCents,
  followUpLabel,
  formatDate,
  formatDateTime,
  formatMonth,
  formatTime,
  fromLocalInput,
  lateLabel,
  money,
  moneyAxis,
  moneyWhole,
  parseAmount,
  percent,
  toLocalInput,
  todayIso,
  usualProbability,
} from './format';

describe('money (R24)', () => {
  it('shows the dollar sign and thousands separators', () => {
    expect(money(1_250_000)).toBe('$12,500');
    expect(money(0)).toBe('$0');
    expect(money(10_000_000_000)).toBe('$100,000,000');
  });

  it('shows cents only when there are some', () => {
    expect(money(1_667)).toBe('$16.67');
    expect(money(1_250_050)).toBe('$12,500.50');
  });

  it('rounds large figures to whole dollars', () => {
    expect(moneyWhole(24_729_049)).toBe('$247,290');
    expect(moneyWhole(24_729_050)).toBe('$247,291');
  });

  it('shortens amounts on chart axes', () => {
    expect(moneyAxis(2_500_000)).toBe('$25k');
    expect(moneyAxis(1_250_000)).toBe('$12.5k');
    expect(moneyAxis(120_000_000)).toBe('$1.2m');
    expect(moneyAxis(0)).toBe('$0');
  });

  it('reads typed amounts with at most two decimal places', () => {
    expect(parseAmount('12500')).toBe(1_250_000);
    expect(parseAmount('$12,500.5')).toBe(1_250_050);
    expect(parseAmount(' 0.01 ')).toBe(1);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('ten')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });

  it('shows percentages', () => {
    expect(percent(50)).toBe('50%');
  });
});

describe('probability and expected revenue', () => {
  it('matches the usual probabilities in R13', () => {
    expect(
      ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'].map((s) =>
        usualProbability(s as never),
      ),
    ).toEqual([10, 25, 50, 75, 100, 0]);
  });

  it('rounds expected revenue half up to the cent, as the backend does', () => {
    expect(expectedRevenueCents(1, 50)).toBe(1);
    expect(expectedRevenueCents(12_345, 10)).toBe(1_235);
    expect(expectedRevenueCents(1, 49)).toBe(0);
  });
});

describe('dates and times (R24)', () => {
  it('shows dates as 23 Nov 2026', () => {
    expect(formatDate('2026-11-23')).toBe('23 Nov 2026');
    expect(formatDate('2027-01-05')).toBe('5 Jan 2027');
    expect(formatDate('2026-09-01')).toBe('1 Sep 2026');
  });

  it('reads a date as a local calendar date, never shifted by the time zone', () => {
    // new Date('2026-01-01') is UTC midnight, which is 31 Dec in the Americas.
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026');
    expect(addDays('2026-11-23', 30)).toBe('2026-12-23');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('adds days across a daylight-saving change', () => {
    // US clocks change on 8 Mar 2026 and 1 Nov 2026; UK clocks on 29 Mar and 25 Oct 2026.
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
  });

  it('shows times in local time', () => {
    const local = new Date(2026, 10, 23, 9, 40);
    const stamp = local.toISOString();
    expect(formatTime(stamp)).toBe('09:40');
    expect(formatDateTime(stamp)).toBe('23 Nov 2026, 09:40');
  });

  it('shows a local time correctly on a daylight-saving day', () => {
    const local = new Date(2026, 2, 29, 14, 5);
    expect(formatDateTime(local.toISOString())).toBe('29 Mar 2026, 14:05');
  });

  it('round-trips the date and time field', () => {
    const local = new Date(2026, 10, 23, 9, 40);
    expect(toLocalInput(local)).toBe('2026-11-23T09:40');
    expect(fromLocalInput('2026-11-23T09:40')).toBe(local.toISOString().replace('.000Z', 'Z'));
  });

  it("gives today in the team's time zone, not the computer's (R30)", () => {
    // Two zones on different days at this moment, so the computer's own day can't pass for both.
    const now = new Date('2026-11-23T10:30:00Z');
    expect(todayIso('Pacific/Pago_Pago', now)).toBe('2026-11-22');
    expect(todayIso('Pacific/Kiritimati', now)).toBe('2026-11-24');
  });

  it("changes today at midnight in the team's time zone, across a new year", () => {
    expect(todayIso('America/New_York', new Date('2027-01-01T04:59:59Z'))).toBe('2026-12-31');
    expect(todayIso('America/New_York', new Date('2027-01-01T05:00:00Z'))).toBe('2027-01-01');
  });

  it('labels chart months', () => {
    expect(formatMonth('2025-12')).toBe('Dec 25');
    expect(formatMonth('2026-11')).toBe('Nov 26');
  });

  it('counts days late', () => {
    expect(lateLabel(1)).toBe('Late, 1 day');
    expect(lateLabel(9)).toBe('Late, 9 days');
  });

  it('labels follow-ups', () => {
    expect(followUpLabel('overdue', 4)).toBe('4 days overdue');
    expect(followUpLabel('overdue', 1)).toBe('1 day overdue');
    expect(followUpLabel('coming_up', 0)).toBe('Due today');
    expect(followUpLabel('coming_up', 1)).toBe('Due in 1 day');
    expect(followUpLabel('coming_up', 7)).toBe('Due in 7 days');
  });
});

describe('timeline labels (R11, R12)', () => {
  it('labels stage changes', () => {
    expect(
      entryLabel({ kind: 'stage_change', from_stage: 'proposal', to_stage: 'negotiation' }),
    ).toBe('Moved from Proposal to Negotiation');
    expect(entryLabel({ kind: 'stage_change', from_stage: 'negotiation', to_stage: 'won' })).toBe(
      'Moved from Negotiation to Won',
    );
  });

  it('labels activities by type', () => {
    expect(entryLabel({ kind: 'activity', activity: { type: 'call' } })).toBe('Call logged');
    expect(entryLabel({ kind: 'activity', activity: { type: 'email' } })).toBe('Email sent');
    expect(entryLabel({ kind: 'activity', activity: { type: 'note' } })).toBe('Note added');
  });
});
