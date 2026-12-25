// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { canonicalAnalyticsPath, sanitizeAnalyticsCapture } from './analyticsPrivacy'

const fixture = 'demo'

const sentinels = {
  freeText: 'SENSITIVE_FREE_TEXT',
  answer: 'SENSITIVE_QUIZ_ANSWER',
  referrer: 'https://private.example/SENSITIVE_REFERRER',
  stack: 'SENSITIVE_STACK_TRACE',
  url: 'https://provamedborgarskap.se/ovning/landet-sverige?answer=SENSITIVE_QUERY#SENSITIVE_HASH',
}

describe('analytics privacy filter', () => {
  it('keeps an allowlisted page metric and removes URLs, referrers, browser fields and study data', () => {
    const capture = sanitizeAnalyticsCapture({
      event: '$pageview', uuid: 'event', $set: { name: sentinels.freeText }, properties: {
        $current_url: sentinels.url, $referrer: sentinels.referrer, $browser: 'Browser',
        selectedAnswer: sentinels.answer, input: sentinels.freeText, $exception_list: [{ stacktrace: sentinels.stack }],
      },
    } as Parameters<typeof sanitizeAnalyticsCapture>[0], true, fixture)
    expect(capture).toEqual({
      event: '$pageview', uuid: 'event', timestamp: undefined,
      properties: {
        token: fixture,
        $current_url: 'https://provamedborgarskap.se/ovning/landet-sverige',
        $host: 'provamedborgarskap.se', $pathname: '/ovning/landet-sverige',
        $geoip_disable: true, $ip: null, $process_person_profile: false,
      },
    })
    expect(JSON.stringify(capture)).not.toContain('SENSITIVE_')
  })

  it('keeps only finite Web Vitals values and valid session identifiers', () => {
    const capture = sanitizeAnalyticsCapture({
      event: '$web_vitals', uuid: 'event', properties: {
        $current_url: 'https://provamedborgarskap.se/kapitel', $web_vitals_LCP_value: 832,
        $web_vitals_INP_value: Infinity, $web_vitals_LCP_event: { element: sentinels.freeText },
        distinct_id: '550e8400-e29b-41d4-a716-446655440000', $session_id: '550e8400-e29b-41d4-a716-446655440000', $window_id: 'not-an-id',
      },
    }, true, fixture)
    expect(capture?.properties).toEqual({
      token: fixture,
      $current_url: 'https://provamedborgarskap.se/kapitel',
      $host: 'provamedborgarskap.se', $pathname: '/kapitel',
      $geoip_disable: true, $ip: null, $process_person_profile: false,
      distinct_id: '550e8400-e29b-41d4-a716-446655440000',
      $session_id: '550e8400-e29b-41d4-a716-446655440000',
      $web_vitals_LCP_value: 832,
    })
  })

  it('fails closed for withdrawn consent, automatic capture and unknown routes', () => {
    const capture = { event: '$autocapture', uuid: 'event', properties: { $current_url: sentinels.url, text: sentinels.freeText } }
    expect(sanitizeAnalyticsCapture(capture, true, fixture)).toBeNull()
    expect(sanitizeAnalyticsCapture({ ...capture, event: '$pageview' }, false, fixture)).toBeNull()
    expect(sanitizeAnalyticsCapture({ ...capture, event: '$pageview', properties: { $current_url: 'https://provamedborgarskap.se/private/SENSITIVE' } }, true, fixture)).toBeNull()
  })

  it.each(['exercise_started', 'exercise_completed'])('sends only an unlinkable %s count and exercise type', (event) => {
    const capture = { event, uuid: 'event', properties: {
      exercise_type: 'practice', $current_url: sentinels.url, $pathname: '/ovning/landet-sverige',
      distinct_id: '550e8400-e29b-41d4-a716-446655440000', $session_id: '550e8400-e29b-41d4-a716-446655440000',
      answer: sentinels.answer, score: 18, questionId: 'k1-q1', $referrer: sentinels.referrer,
    } }
    const clean = sanitizeAnalyticsCapture(capture, true, fixture)
    expect(clean?.properties).toEqual({
      token: fixture, $host: 'provamedborgarskap.se', exercise_type: 'practice',
      $geoip_disable: true, $ip: null, $process_person_profile: false, distinct_id: expect.any(String),
    })
    expect(clean?.properties.distinct_id).not.toBe(capture.properties.distinct_id)
    expect(sanitizeAnalyticsCapture(capture, true, fixture)?.properties.distinct_id).not.toBe(clean?.properties.distinct_id)
    expect(sanitizeAnalyticsCapture(capture, false, fixture)).toBeNull()
    expect(sanitizeAnalyticsCapture({ ...capture, properties: { exercise_type: 'mock_exam' } }, true, fixture)?.properties.exercise_type).toBe('mock_exam')
    expect(sanitizeAnalyticsCapture({ ...capture, properties: { exercise_type: 'k1-q1' } }, true, fixture)).toBeNull()
  })

  it('counts a consented directory open without sending the page, link, or study data', () => {
    const capture = sanitizeAnalyticsCapture({
      event: 'chatgpt_plugin_directory_opened', uuid: 'event', properties: {
        href: 'https://chatgpt.com/plugins/plugin_asdk_app_6ade10efb1c081918b034537ecffb334',
        $current_url: sentinels.url, answer: sentinels.answer, $referrer: sentinels.referrer,
      },
    }, true, fixture)
    expect(capture?.properties).toEqual({
      token: fixture, $host: 'provamedborgarskap.se', distinct_id: expect.any(String),
      $geoip_disable: true, $ip: null, $process_person_profile: false,
    })
    expect(JSON.stringify(capture)).not.toContain('SENSITIVE_')
    expect(sanitizeAnalyticsCapture({ event: 'chatgpt_plugin_directory_opened', uuid: 'event', properties: {} }, false, fixture)).toBeNull()
  })

  it('recognizes only canonical public routes', () => {
    expect(canonicalAnalyticsPath('/')).toBe('/')
    expect(canonicalAnalyticsPath('/kapitel/landet-sverige')).toBe('/kapitel/landet-sverige')
    expect(canonicalAnalyticsPath('/kapitel/unknown')).toBeUndefined()
    expect(canonicalAnalyticsPath('/integritet/')).toBe('/integritet')
  })
})
