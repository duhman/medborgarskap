// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  getAnalyticsConsent,
  purgeAnalyticsStorage,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
  isAnalyticsRetentionConfigured,
} from './analyticsConsent'

beforeEach(() => {
  localStorage.clear()
})

describe('analytics consent', () => {
  it('requires a bounded, explicit analytics retention period', () => {
    expect(isAnalyticsRetentionConfigured(undefined)).toBe(false)
    expect(isAnalyticsRetentionConfigured('0')).toBe(false)
    expect(isAnalyticsRetentionConfigured('12')).toBe(true)
    expect(isAnalyticsRetentionConfigured('85')).toBe(false)
    expect(isAnalyticsRetentionConfigured('12 months')).toBe(false)
  })

  it('is unset until the visitor chooses, and the choice is saved (localStorage)', () => {
    expect(getAnalyticsConsent()).toBeNull()
    setAnalyticsConsent('granted')
    expect(getAnalyticsConsent()).toBe('granted')
    expect(localStorage.getItem('medborgarskap-analytics-consent-v4')).toBe('granted')
    setAnalyticsConsent('denied')
    expect(getAnalyticsConsent()).toBe('denied')
    expect(localStorage.getItem('medborgarskap-analytics-consent-v4')).toBe('denied')
  })

  it.each(['v1', 'v2', 'v3'])('renews a %s yes and preserves a no until a fresh choice', (version) => {
    const prior = `medborgarskap-analytics-consent-${version}`
    localStorage.setItem(prior, 'granted')
    expect(getAnalyticsConsent()).toBeNull()
    localStorage.setItem(prior, 'denied')
    expect(getAnalyticsConsent()).toBe('denied')
    setAnalyticsConsent('granted')
    expect(localStorage.getItem(prior)).toBeNull()
    expect(getAnalyticsConsent()).toBe('granted')
  })

  it.each(['v1', 'v2', 'v3'])('honors a refusal from a %s tab even after a renewed yes', (version) => {
    setAnalyticsConsent('granted')
    localStorage.setItem(`medborgarskap-analytics-consent-${version}`, 'denied')
    expect(getAnalyticsConsent()).toBe('denied')
    setAnalyticsConsent('granted')
    expect(getAnalyticsConsent()).toBe('granted')
  })

  it('treats an earlier opt-out as a no, and never treats unknown values as a yes', () => {
    localStorage.setItem('medborgarskap-analytics-opt-out', '1')
    expect(getAnalyticsConsent()).toBe('denied')
    localStorage.clear()
    localStorage.setItem('medborgarskap-analytics-consent-v4', 'yes')
    expect(getAnalyticsConsent()).toBeNull()
  })

  it('removes the old opt-out marker once a new choice is saved', () => {
    localStorage.setItem('medborgarskap-analytics-opt-out', '1')
    setAnalyticsConsent('granted')
    expect(localStorage.getItem('medborgarskap-analytics-opt-out')).toBeNull()
    expect(getAnalyticsConsent()).toBe('granted')
  })

  it('tells subscribers when the choice changes, and stops after unsubscribe', () => {
    let calls = 0
    const unsubscribe = subscribeAnalyticsConsent(() => {
      calls += 1
    })
    setAnalyticsConsent('granted')
    setAnalyticsConsent('denied')
    expect(calls).toBe(2)
    unsubscribe()
    setAnalyticsConsent('granted')
    expect(calls).toBe(2)
  })

  it('a no deletes the analytics id PostHog keeps in localStorage, and nothing else', () => {
    localStorage.setItem('ph_phc_abc_posthog', '{"distinct_id":"x"}')
    localStorage.setItem('medborgarskap-progress-v1', '{}')
    setAnalyticsConsent('denied')
    expect(localStorage.getItem('ph_phc_abc_posthog')).toBeNull()
    expect(localStorage.getItem('medborgarskap-progress-v1')).toBe('{}')
  })

  it('a no also deletes the consent flag PostHog keeps under its project token', () => {
    localStorage.setItem('__ph_opt_in_out_phc_abc', '1')
    setAnalyticsConsent('denied')
    expect(localStorage.getItem('__ph_opt_in_out_phc_abc')).toBeNull()
  })

  it('purging expires a PostHog cookie left by the old setup', () => {
    document.cookie = 'ph_phc_abc_posthog=1; path=/'
    document.cookie = 'other=1; path=/'
    purgeAnalyticsStorage()
    expect(document.cookie).not.toContain('ph_phc_abc_posthog')
    expect(document.cookie).toContain('other=1')
  })
})
