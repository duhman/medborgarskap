import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { PostHog } from 'posthog-js'
import { hasAnalyticsConsent, purgeAnalyticsStorage, subscribeAnalyticsConsent } from '../lib/analyticsConsent'
import { getAnalyticsClient } from '../lib/analyticsClient'

type AnalyticsProviderProps = {
  children: ReactNode
}

function scheduleDeferred(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout: 3000 })
    return () => window.cancelIdleCallback(id)
  }
  const timer = window.setTimeout(task, 1)
  return () => window.clearTimeout(timer)
}

export function AnalyticsProvider({ children }: AnalyticsProviderProps) {
  const location = useLocation()
  const [posthog, setPostHog] = useState<PostHog | null>(null)

  useEffect(() => {
    let cancelled = false
    const cancelTask = scheduleDeferred(() => {
      getAnalyticsClient()
        .then((client) => {
          if (!cancelled && client) setPostHog(client)
        })
        .catch(() => {
          // Blocked by an ad blocker or offline: the site works the same without analytics.
        })
    })
    return () => {
      cancelled = true
      cancelTask()
    }
  }, [])

  // A no stops the running client at once. A later yes resumes it, or starts it when this page
  // load began without consent.
  useEffect(() => {
    let cancelled = false
    const apply = () => {
      if (!hasAnalyticsConsent()) {
        posthog?.opt_out_capturing()
        // opt_out_capturing writes posthog-js's own consent flag; a no leaves nothing of it behind.
        purgeAnalyticsStorage()
      } else if (posthog) {
        const wasOptedOut = posthog.has_opted_out_capturing()
        posthog.opt_in_capturing({ captureEventName: false })
        if (wasOptedOut) posthog.capture('$pageview')
      } else {
        getAnalyticsClient()
          .then((client) => {
            if (!cancelled && client) setPostHog(client)
          })
          .catch(() => undefined)
      }
    }
    if (posthog) apply()
    const unsubscribe = subscribeAnalyticsConsent(apply)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [posthog])

  useEffect(() => {
    if (!posthog) return
    posthog.capture('$pageview')
  }, [posthog, location.pathname])

  return children
}
