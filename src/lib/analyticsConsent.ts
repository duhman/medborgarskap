import { useSyncExternalStore } from 'react'
import { canonicalOrigin } from './analyticsPrivacy'

/**
 * Visitor statistics (PostHog) run only after the visitor says yes. The choice is kept in
 * localStorage and can be changed on /integritet at any time.
 */
export type AnalyticsConsent = 'granted' | 'denied'

const CONSENT_STORE = 'medborgarskap-analytics-consent-v4'
// Previous notices did not cover the aggregate directory-open count. Keep refusals, ask again after a yes.
const PREVIOUS_CHOICES = ['medborgarskap-analytics-consent-v1', 'medborgarskap-analytics-consent-v2', 'medborgarskap-analytics-consent-v3']
/** Written by the opt-out checkbox before consent existed (2026-10-30). Counts as a no. */
const LEGACY_OPT_OUT = 'medborgarskap-analytics-opt-out'

const listeners = new Set<() => void>()
/** Used when storage is blocked, so the choice still lasts for this visit. */
let memoryFallback: AnalyticsConsent | undefined

export function getAnalyticsConsent(): AnalyticsConsent | null {
  if (memoryFallback !== undefined) return memoryFallback
  try {
    if (PREVIOUS_CHOICES.some((key) => localStorage.getItem(key) === 'denied') || localStorage.getItem(LEGACY_OPT_OUT) === '1') return 'denied'
    const value = localStorage.getItem(CONSENT_STORE)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

/** True only after an explicit yes. */
export function hasAnalyticsConsent(): boolean {
  return getAnalyticsConsent() === 'granted'
}

/**
 * Deletes what PostHog stored on this device: its localStorage entry, its own consent flag
 * (`__ph_opt_in_out_<token>`) and any old cookie.
 */
export function purgeAnalyticsStorage(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^ph_.+_posthog$/.test(key) || key.startsWith('__ph_opt_in_out')) localStorage.removeItem(key)
    }
  } catch {
    // Blocked storage: nothing was saved.
  }
  if (typeof document === 'undefined') return
  const host = window.location.hostname
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]?.trim()
    if (!name || !/^ph_.+_posthog$/.test(name)) continue
    for (const domain of ['', `; domain=${host}`, `; domain=.${host.replace(/^www\./, '')}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`
    }
  }
}

export function setAnalyticsConsent(consent: AnalyticsConsent): void {
  try {
    localStorage.setItem(CONSENT_STORE, consent)
    for (const key of PREVIOUS_CHOICES) localStorage.removeItem(key)
    localStorage.removeItem(LEGACY_OPT_OUT)
    memoryFallback = undefined
  } catch {
    memoryFallback = consent
  }
  if (consent === 'denied') purgeAnalyticsStorage()
  listeners.forEach((listener) => listener())
}

export function subscribeAnalyticsConsent(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === CONSENT_STORE || PREVIOUS_CHOICES.includes(e.key) || e.key === LEGACY_OPT_OUT) listener()
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

/** A deliberately declared, reviewable retention period is required before analytics can run. */
export function isAnalyticsRetentionConfigured(value: string | undefined): boolean {
  return value !== undefined && /^(?:[1-9]|[1-7][0-9]|8[0-4])$/.test(value)
}

export const analyticsRetentionMonths = Number(import.meta.env.VITE_PUBLIC_POSTHOG_RETENTION_MONTHS)

/** Whether this build sends statistics at all. Missing retention configuration fails closed. */
export const analyticsConfigured = Boolean(
  import.meta.env.VITE_PUBLIC_POSTHOG_KEY &&
    import.meta.env.VITE_PUBLIC_POSTHOG_HOST &&
    isAnalyticsRetentionConfigured(import.meta.env.VITE_PUBLIC_POSTHOG_RETENTION_MONTHS),
)

// The local browser suite uses a reserved, intercepted endpoint.
export function analyticsAvailable(): boolean {
  return analyticsConfigured && (window.location.origin === canonicalOrigin ||
    import.meta.env.VITE_PUBLIC_POSTHOG_HOST === 'https://posthog.e2e.invalid')
}

/**
 * The visitor's choice for rendering. 'unknown' in the prerendered page and during hydration, so
 * the banner never appears in server HTML and the first client render matches it.
 */
export function useAnalyticsConsent(): AnalyticsConsent | null | 'unknown' {
  return useSyncExternalStore(subscribeAnalyticsConsent, getAnalyticsConsent, () => 'unknown')
}
