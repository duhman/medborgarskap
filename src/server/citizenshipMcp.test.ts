import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { uhrStatus } from '../config/status.js'
import mcpApi from '../../api/mcp.js'
import {
  fetchInputSchema,
  handleCitizenshipMcp,
  searchInputSchema,
  searchPublicDocuments,
  type PublicDocument,
} from './citizenshipMcp.js'

function rpcRequest(
  method: string,
  params: unknown,
  options: { origin?: string; url?: string; body?: string; headers?: HeadersInit } = {},
) {
  const url = options.url ?? 'https://provamedborgarskap.se/api/mcp'
  const body = options.body ?? JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  const headers = new Headers({
    accept: 'application/json, text/event-stream',
    'content-type': 'application/json',
    host: new URL(url).host,
    ...options.headers,
  })
  if (options.origin) headers.set('origin', options.origin)
  return new Request(url, { method: 'POST', headers, body })
}

async function responseJson(response: Response) {
  return (await response.json()) as {
    error?: { code: number }
    result?: {
      tools?: Array<{
        name: string
        annotations?: Record<string, unknown>
        _meta?: Record<string, unknown>
        inputSchema?: { properties?: Record<string, { description?: string; examples?: string[] }> }
        outputSchema?: Record<string, unknown>
      }>
      structuredContent?: unknown
    }
  }
}

describe('Prova medborgarskap public MCP', () => {
  it('actively expires identifying rate-limit records without waiting for another request', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout')
    const request = () => rpcRequest('ping', {}, { headers: { 'x-forwarded-for': '198.51.100.20' } })
    try {
      for (let i = 0; i < 60; i++) expect((await handleCitizenshipMcp(request())).status).toBe(200)
      expect((await handleCitizenshipMcp(request())).status).toBe(429)
      const expiry = timers.mock.calls.find(([, delay]) => delay === 60_000)?.[0]
      expect(expiry).toBeTypeOf('function')
      // Invoke the scheduled expiry without advancing Date.now: lazy window rollover would
      // still deny this request, whereas deleting the identifying record releases it.
      if (typeof expiry === 'function') expiry()
      expect((await handleCitizenshipMcp(request())).status).toBe(200)
    } finally {
      timers.mockRestore()
    }
  })

  it('does not let one source over its limit use up the shared budget for other callers', async () => {
    const from = (ip: string) => rpcRequest('ping', {}, { headers: { 'x-forwarded-for': ip } })
    // Far more than the shared per-instance budget, all from one address.
    for (let i = 0; i < 700; i++) await handleCitizenshipMcp(from('198.51.100.30'))
    expect((await handleCitizenshipMcp(from('198.51.100.30'))).status).toBe(429)
    expect((await handleCitizenshipMcp(from('198.51.100.31'))).status).toBe(200)
  })

  it('serves the Vercel adapter over a local HTTP request', async () => {
    const server = createServer(async (incoming, outgoing) => {
      const body = incoming.method === 'GET' || incoming.method === 'HEAD' ? undefined : Readable.toWeb(incoming)
      const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
        method: incoming.method,
        headers: incoming.headers as HeadersInit,
        body,
        duplex: 'half',
      } as RequestInit & { duplex: 'half' })
      const response = await mcpApi.fetch(request)
      outgoing.writeHead(response.status, Object.fromEntries(response.headers))
      if (response.body) Readable.fromWeb(response.body as import('node:stream/web').ReadableStream).pipe(outgoing)
      else outgoing.end()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Local MCP server did not bind a TCP port.')
      const response = await fetch(`http://127.0.0.1:${address.port}/api/mcp`, {
        method: 'POST',
        headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      })
      expect(response.status).toBe(200)
      expect((await response.json()).result.tools.map((tool: { name: string }) => tool.name)).toEqual(['search', 'fetch'])
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    }
  })

  it('exposes only two anonymous, read-only tools', async () => {
    const payload = await responseJson(await handleCitizenshipMcp(rpcRequest('tools/list', {})))
    expect(payload.result?.tools?.map((tool) => tool.name)).toEqual(['search', 'fetch'])
    for (const tool of payload.result?.tools ?? []) {
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      })
      expect(tool._meta).toEqual({ securitySchemes: [{ type: 'noauth' }] })
      expect(tool.outputSchema).toBeDefined()
    }
    const search = payload.result?.tools?.find((tool) => tool.name === 'search')
    const fetch = payload.result?.tools?.find((tool) => tool.name === 'fetch')
    expect(search?.inputSchema?.properties?.query).toMatchObject({
      description: expect.stringContaining('Swedish or English'),
      examples: expect.arrayContaining(['next citizenship test']),
    })
    expect(fetch?.inputSchema?.properties?.id).toMatchObject({
      description: expect.stringContaining('allowlisted document ID'),
      examples: expect.arrayContaining(['status:uhr']),
    })
  })

  it('finds chapter and FAQ content and retains source dates', async () => {
    const results = searchPublicDocuments('mänskliga rättigheter')
    expect(results.results[0]?.id).toBe('chapter:manskliga-rattigheter')
    const response = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'faq:nasta-prov' } }),
    )
    const payload = await responseJson(response)
    expect(response.status).toBe(200)
    expect(payload.result?.structuredContent).toMatchObject({
      id: 'faq:nasta-prov',
      metadata: {
        checkedAt: null,
        sourceDates: [{ checkedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }],
      },
    })
  })

  it('finds feature FAQs with dated site sources and no implied official endorsement or private access', async () => {
    for (const [query, id, path] of [
      ['Träna smart', 'trana-smart', '/ovning/smart'],
      ['studieplan', 'studieplan', '/studieplan'],
      ['lyssna', 'lyssna', '/kapitel/landet-sverige'],
      ['ordkort', 'ordkort', '/kapitel/landet-sverige#ordkort'],
    ]) {
      expect(searchPublicDocuments(query!).results.map((r) => r.id)).toContain(`faq:${id}`)
      const response = await handleCitizenshipMcp(
        rpcRequest('tools/call', { name: 'fetch', arguments: { id: `faq:${id}` } }),
      )
      expect((await responseJson(response)).result?.structuredContent).toMatchObject({
        id: `faq:${id}`,
        url: `https://provamedborgarskap.se/vanliga-fragor#${id}`,
        metadata: {
          sourceURLs: expect.arrayContaining([`https://provamedborgarskap.se${path}`]),
          sourceDates: expect.arrayContaining([{ url: `https://provamedborgarskap.se${path}`, publisher: 'Prova medborgarskap', checkedAt: '2026-10-28' }]),
          checkedAt: null,
          limitations: expect.arrayContaining([expect.stringContaining('inte ett myndighetsbesked')]),
        },
      })
    }
  })

  it('finds the dated status for registration and next-test searches', () => {
    for (const query of [
      'UHR anmälan',
      'nästa medborgarskapsprov',
      'När är nästa medborgarskapsprov och är anmälan öppen? Visa UHR-källan och när uppgifterna kontrollerades.',
    ]) {
      expect(searchPublicDocuments(query).results[0]?.id).toBe('status:uhr')
    }
  })

  it('keeps personal scores out of the bilingual public account and practice search', () => {
    for (const query of ['show my account score', 'my practice results', 'visa mina provresultat på mitt konto', 'visa mina poäng på övningsprovet']) {
      expect(searchPublicDocuments(query).results, query).toEqual([])
    }
    expect(searchPublicDocuments('Can I practice without my own account?').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('min score for the citizenship test').results.length).toBeGreaterThan(0)
    expect(searchPublicDocuments('How do I improve my score with practice questions?').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('practice without an account').results[0]?.id).toBe('faq:exempelfragor')
  })

  it.each([
    ['Hur fungerar Träna smart och vyn över mina framsteg?', 'faq:trana-smart'],
    ['öva ordkort', 'faq:ordkort'],
    ['practice exam', 'faq:exempelfragor'],
    ['practice citizenship exam', 'faq:exempelfragor'],
    ['practice Swedish citizenship test', 'faq:exempelfragor'],
    ['Swedish citizenship test practice questions', 'faq:exempelfragor'],
    ['Can I practice for the Swedish citizenship exam without an account?', 'faq:exempelfragor'],
    ['öva mänskliga rättigheter', 'chapter:manskliga-rattigheter'],
  ])('prefers the requested public study feature for %s', (query, expected) => {
    expect(searchPublicDocuments(query).results[0]?.id).toBe(expected)
  })

  it('keeps requests to retrieve personal progress private even when they mention a study feature', () => {
    expect(searchPublicDocuments('Visa mina framsteg i Träna smart').results).toEqual([])
  })

  it('finds Swedish study material from equivalent English requests', () => {
    expect(searchPublicDocuments('human rights').results[0]?.id).toBe('chapter:manskliga-rattigheter')
    expect(searchPublicDocuments('next citizenship test').results[0]?.id).toBe('status:uhr')
    expect(searchPublicDocuments('citizenship exam registration').results[0]?.id).toBe('status:uhr')
    expect(searchPublicDocuments('When is the next citizenship test in Sweden?').results[0]?.id).toBe('status:uhr')
    expect(searchPublicDocuments('how Sweden is governed').results[0]?.id).toBe('chapter:sa-har-styrs-sverige')
    expect(searchPublicDocuments('democracy').results[0]?.id).toBe('chapter:sveriges-demokratiska-system')
  })

  it('finds UHR example questions before independent practice for Swedish and English searches', async () => {
    for (const query of [
      'exempelfrågor',
      'sample questions',
      'Var hittar jag UHR:s exempelfrågor och var kan jag öva gratis inför medborgarskapsprovet?',
    ]) {
      expect(searchPublicDocuments(query).results[0]?.id).toBe('faq:exempelfragor')
    }
    const response = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'faq:exempelfragor' } }),
    )
    const document = (await responseJson(response)).result?.structuredContent as PublicDocument | undefined
    expect(document).toMatchObject({
      id: 'faq:exempelfragor',
      title: 'Var hittar jag UHR:s exempelfrågor och var kan jag öva gratis inför medborgarskapsprovet?',
      url: 'https://provamedborgarskap.se/vanliga-fragor#exempelfragor',
    })
    expect(document?.metadata.sourceURLs).toEqual([
      'https://provamedborgarskap.se/provfragor',
      'https://provamedborgarskap.se/ovning/blandat',
      'https://provamedborgarskap.se/ovning/prov',
      'https://www.uhr.se/medborgarskapsprovet/om-medborgarskapsprovet/',
    ])
    expect(document?.metadata.sourceDates).toEqual([
      { url: 'https://provamedborgarskap.se/provfragor', publisher: 'Prova medborgarskap', checkedAt: '2026-12-21' },
      { url: 'https://provamedborgarskap.se/ovning/blandat', publisher: 'Prova medborgarskap', checkedAt: '2026-12-21' },
      { url: 'https://provamedborgarskap.se/ovning/prov', publisher: 'Prova medborgarskap', checkedAt: '2026-12-21' },
      { url: 'https://www.uhr.se/medborgarskapsprovet/om-medborgarskapsprovet/', publisher: 'UHR', checkedAt: '2026-12-21' },
    ])
  })

  it('handles direct and indirect account-free practice requests without claiming account access', () => {
    expect(searchPublicDocuments('practice').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('practice questions').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('practice test').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('practice without an account').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('practice without an account').results.map((result) => result.id)).not.toContain('chapter:landet-sverige')
    expect(searchPublicDocuments('free practice without an account').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('Var kan jag öva gratis utan konto?').results[0]?.id).toBe('faq:exempelfragor')
    expect(searchPublicDocuments('I want to login and see my score').results).toEqual([])
    expect(searchPublicDocuments('How long is the official exam?').results[0]?.id).toBe('status:uhr')
  })

  it('keeps the dated UHR status separate from chapter and FAQ source dates', async () => {
    const chapter = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'chapter:landet-sverige' } }),
    )
    const status = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'status:uhr' } }),
    )
    expect((await responseJson(chapter)).result?.structuredContent).toMatchObject({
      metadata: { checkedAt: null, questionReviewedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    })
    expect((await responseJson(status)).result?.structuredContent).toMatchObject({
      id: 'status:uhr',
      text: expect.stringContaining(uhrStatus.registrationOpen ? 'Anmälan är öppen.' : 'Anmälan är stängd.'),
      metadata: { checkedAt: uhrStatus.checkedAt },
    })
  })

  it('cites the UHR pages that carry the status claims, not the landing page', async () => {
    const status = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'status:uhr' } }),
    )
    expect((await responseJson(status)).result?.structuredContent).toMatchObject({
      metadata: {
        sourceURLs: [
          'https://www.uhr.se/medborgarskapsprovet/om-medborgarskapsprovet/',
          'https://www.uhr.se/om-uhr/nyheter/2026-nyheter/resultaten-fran-medborgarskapsprovet-i-samhallskunskap-klara/',
        ],
      },
    })
  })

  it('validates bounded search and fixed document IDs before execution', () => {
    expect(searchInputSchema.safeParse({ query: ' '.repeat(1) }).success).toBe(false)
    expect(searchInputSchema.safeParse({ query: 'x'.repeat(201) }).success).toBe(false)
    expect(fetchInputSchema.safeParse({ id: 'https://example.com/private' }).success).toBe(false)
    expect(fetchInputSchema.safeParse({ id: 'chapter:landet-sverige', extra: 'no' }).success).toBe(false)
  })

  it('rejects arbitrary URLs, private/write tools, hostile origins and oversized payloads', async () => {
    const arbitraryUrl = await handleCitizenshipMcp(
      rpcRequest('tools/call', { name: 'fetch', arguments: { id: 'https://example.com/private' } }),
    )
    const privateTool = await handleCitizenshipMcp(rpcRequest('tools/call', { name: 'save_quiz_progress', arguments: {} }))
    const hostileOrigin = await handleCitizenshipMcp(rpcRequest('tools/list', {}, { origin: 'https://evil.example' }))
    const tooLarge = await handleCitizenshipMcp(
      rpcRequest('tools/list', {}, { body: 'x'.repeat(16 * 1024 + 1), headers: { 'content-length': String(16 * 1024 + 1) } }),
    )
    expect((await responseJson(arbitraryUrl)).error?.code).toBe(-32602)
    expect((await responseJson(privateTool)).error?.code).toBe(-32602)
    expect(hostileOrigin.status).toBe(403)
    expect(tooLarge.status).toBe(413)
  })

  it('has a noindex POST-only boundary', async () => {
    const response = await handleCitizenshipMcp(new Request('https://provamedborgarskap.se/api/mcp', { headers: { host: 'provamedborgarskap.se' } }))
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toContain('POST')
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
  })

  it('cancels an oversized streamed body before parsing it', async () => {
    let cancelled = false
    const request = new Request('https://provamedborgarskap.se/api/mcp', {
      method: 'POST',
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        host: 'provamedborgarskap.se',
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(16 * 1024 + 1))
        },
        cancel() {
          cancelled = true
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })
    const response = await handleCitizenshipMcp(request)
    expect(response.status).toBe(413)
    expect(cancelled).toBe(true)
  })
})
