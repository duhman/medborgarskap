import { describe, expect, it } from 'vitest'
import { chapterMetaList } from '../content/chapters/meta'
import { addDays, buildPlan, currentWeek, isStudyPlan, MAX_PLAN_WEEKS, planEnded, reviewWeeks, weeksUntil } from './studyPlan'

describe('study plan', () => {
  it.each([1, 2, 3, 4, 8, 12, 16, 22, 30])('covers every chapter once, in order, in %i weeks', (weeks) => {
    const plan = buildPlan(chapterMetaList, weeks)
    expect(plan).toHaveLength(Math.max(weeks, 1))
    const order = plan.flatMap((w) => w.chapters.map((c) => c.number))
    expect(order).toEqual(chapterMetaList.map((c) => c.number))
    for (const w of plan) expect(w.review).toBe(w.chapters.length === 0)
    expect(plan[0].review).toBe(false)
    if (weeks >= 3) expect(plan.at(-1)?.review).toBe(true)
  })

  it('keeps weeks about the same size and leaves repetition at the end', () => {
    const plan = buildPlan(chapterMetaList, 8)
    expect(reviewWeeks(8)).toBe(2)
    expect(plan.slice(-2).every((w) => w.review)).toBe(true)
    const sizes = plan.filter((w) => !w.review).map((w) => w.chapters.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2)
  })

  it('finds the current week and counts weeks', () => {
    const s = { start: '2026-10-26', weeks: 8 }
    expect(currentWeek(s, '2026-10-20')).toBe(1)
    expect(currentWeek(s, '2026-11-01')).toBe(1)
    expect(currentWeek(s, '2026-11-02')).toBe(2)
    expect(currentWeek(s, '2027-06-01')).toBe(8)
    expect(weeksUntil('2026-10-25', '2027-04-01')).toBe(22)
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })

  it('knows when the plan is over', () => {
    const s = { start: '2026-10-26', weeks: 4 }
    expect(planEnded(s, '2026-10-26')).toBe(false)
    expect(planEnded(s, '2026-11-22')).toBe(false)
    expect(planEnded(s, '2026-11-23')).toBe(true)
    expect(planEnded(s, '2027-01-01')).toBe(true)
  })

  it('accepts a saved plan only with a real YYYY-MM-DD start and a length the page can show', () => {
    expect(isStudyPlan({ start: '2026-12-01', weeks: 8 })).toBe(true)
    expect(isStudyPlan({ start: '2028-02-29', weeks: MAX_PLAN_WEEKS })).toBe(true)
    for (const start of ['+275760-09-13', '-000001-01-01', '2026-12', '2026-12-1', '2026-12-01\n', ' 2026-12-01', '2026-02-31', '2026-13-01', '']) {
      expect(isStudyPlan({ start, weeks: 8 }), JSON.stringify(start)).toBe(false)
    }
    for (const weeks of [MAX_PLAN_WEEKS + 1, 2 ** 32, Number.MAX_SAFE_INTEGER, Infinity, NaN, 1.5, 0, -1]) {
      expect(isStudyPlan({ start: '2026-12-01', weeks }), String(weeks)).toBe(false)
    }
  })

  it('accepts a late start only when every day the page shows can be written YYYY-MM-DD', () => {
    expect(isStudyPlan({ start: '9999-12-31', weeks: 1 })).toBe(false)
    const last = { start: '9999-12-24', weeks: 1 }
    expect(isStudyPlan(last)).toBe(true)
    expect(addDays(last.start, 6)).toBe('9999-12-30')
    expect(planEnded(last, '2026-12-26')).toBe(false)
  })
})
