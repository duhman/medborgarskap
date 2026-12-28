import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { officialLinks, uhrStatus } from '../config/status.js'
import { allChapters } from '../content/chapters/all.js'
import { SOURCE_PDF_VERSION, sverigeIFokusPdfUrl } from '../content/chapters/meta.js'
import { faqEntries } from '../content/faq.js'

const CANONICAL_ORIGIN = 'https://provamedborgarskap.se'
const ENDPOINT_PATH = '/api/mcp'
const MAX_REQUEST_BYTES = 16 * 1024
const MAX_RESPONSE_BYTES = 128 * 1024
const REQUEST_TIMEOUT_MS = 5_000
const MAX_QUERY_LENGTH = 200
const MAX_RESULTS = 10
const RATE_WINDOW_MS = 60_000
const MAX_REQUESTS_PER_SOURCE = 60
const MAX_REQUESTS_PER_ISOLATE = 600
const MAX_RATE_SOURCES = 500
const allowedMethods = new Set([
  'initialize',
  'notifications/initialized',
  'notifications/cancelled',
  'ping',
  'tools/list',
  'tools/call',
])

export type PublicDocument = {
  id: `chapter:${string}` | `faq:${string}` | 'status:uhr'
  title: string
  description: string
  url: string
  text: string
  metadata: {
    sourceURLs: string[]
    checkedAt: string | null
    sourceDates: Array<{ url: string; publisher: string; checkedAt: string | null }>
    questionReviewedAt: string | null
    limitations: string[]
  }
}

const nextExam = `Nästa medborgarskapsprov ${uhrStatus.nextSitting}.`
const registration = uhrStatus.registrationOpen ? 'Anmälan är öppen.' : 'Anmälan är stängd.'

const publicDocuments: PublicDocument[] = [
  ...allChapters.map((chapter) => ({
    id: `chapter:${chapter.slug}` as const,
    title: `Kapitel ${chapter.number}: ${chapter.title}`,
    description: chapter.intro,
    url: `${CANONICAL_ORIGIN}/kapitel/${chapter.slug}`,
    text: [chapter.intro, ...(chapter.bullets ?? []), ...(chapter.summaryEasy ?? [])].join('\n\n'),
    metadata: {
      sourceURLs: [sverigeIFokusPdfUrl],
      checkedAt: null,
      sourceDates: [{ url: sverigeIFokusPdfUrl, publisher: 'UHR', checkedAt: null }],
      questionReviewedAt: chapter.review?.reviewedAt ?? null,
      limitations: [
        `Sammanfattningen bygger på UHR:s Sverige i fokus, korrigerad version ${SOURCE_PDF_VERSION}.`,
        'questionReviewedAt avser bara övningsfrågornas granskning mot PDF-versionen, inte en ny kontroll av sammanfattningen.',
        'Detta är studiehjälp från en fristående webbplats, inte UHR:s prov eller ett myndighetsbesked.',
      ],
    },
  })),
  ...faqEntries.map((faq) => ({
    id: `faq:${faq.id}` as const,
    title: faq.question,
    description: faq.answer[0] ?? faq.question,
    url: `${CANONICAL_ORIGIN}/vanliga-fragor#${faq.id}`,
    text: faq.answer.join('\n\n'),
    metadata: {
      sourceURLs: faq.sources.map((source) => source.url),
      checkedAt: null,
      sourceDates: faq.sources.map((source) => ({ url: source.url, publisher: source.publisher, checkedAt: source.checkedAt })),
      questionReviewedAt: null,
      limitations: [
        ...(faq.sources.some((source) => source.publisher === 'Prova medborgarskap')
          ? ['Beskriver webbplatsens egna funktioner, inte ett myndighetsbesked. Verktyget kan inte läsa eller ändra din studieplan, repetitionshistorik eller andra privata framsteg.']
          : ['UHR och Migrationsverket kan ändra sina krav, datum och avgifter. Kontrollera alltid den länkade myndighetskällan innan du fattar beslut.']),
        'Verktyget ger allmän information och kan inte avgöra en persons rätt till svenskt medborgarskap eller prov.',
      ],
    },
  })),
  {
    id: 'status:uhr',
    title: 'När är nästa medborgarskapsprov? Datum och anmälan hos UHR',
    description: `${nextExam} ${registration}`,
    url: `${CANONICAL_ORIGIN}/vanliga-fragor#nasta-prov`,
    text: [nextExam, registration, uhrStatus.notes].join('\n\n'),
    metadata: {
      sourceURLs: [officialLinks.overview, officialLinks.trialResults],
      checkedAt: uhrStatus.checkedAt,
      sourceDates: [
        { url: officialLinks.overview, publisher: 'UHR', checkedAt: uhrStatus.checkedAt },
        { url: officialLinks.trialResults, publisher: 'UHR', checkedAt: uhrStatus.checkedAt },
      ],
      questionReviewedAt: null,
      limitations: [
        'UHR kan ändra tidplanen. Datum, plats, provtid, antal frågor, avgift och anmälan är bara bekräftade när UHR har publicerat dem.',
        'Detta är ett daterat läge från en fristående webbplats, inte en direktkontroll i realtid.',
      ],
    },
  },
]

const documentsById = new Map(publicDocuments.map((document) => [document.id, document]))

export const searchInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(MAX_QUERY_LENGTH)
    .describe('A Swedish or English topic, including free practice without an account, UHR sample questions or the next citizenship test.')
    .meta({ examples: ['mänskliga rättigheter', 'free practice without an account', 'next citizenship test'] }),
}).strict()
export const fetchInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .describe('An allowlisted document ID returned by search, or status:uhr for the dated UHR exam status.')
      .meta({ examples: ['chapter:manskliga-rattigheter', 'status:uhr'] })
      .refine((id): id is PublicDocument['id'] => documentsById.has(id as PublicDocument['id']), 'Unknown public document ID.'),
  })
  .strict()
const sourceUrlSchema = z.url().refine((value) => {
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password
}, 'Expected a safe HTTPS URL.')
const documentSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    url: sourceUrlSchema,
    text: z.string(),
    metadata: z
      .object({
        sourceURLs: z.array(sourceUrlSchema).min(1),
        checkedAt: z.string().date().nullable(),
        sourceDates: z.array(z.object({ url: sourceUrlSchema, publisher: z.string().min(1), checkedAt: z.string().date().nullable() }).strict()).min(1),
        questionReviewedAt: z.string().date().nullable(),
        limitations: z.array(z.string()).min(1),
      })
      .strict(),
  })
  .strict()
const searchResultSchema = z.object({ id: z.string(), title: z.string(), url: sourceUrlSchema }).strict()
export const searchOutputSchema = z.object({ results: z.array(searchResultSchema).max(MAX_RESULTS) }).strict()
export const fetchOutputSchema = documentSchema

const stopWords = new Set([
  'att',
  'av',
  'det',
  'en',
  'ett',
  'for',
  'fran',
  'hur',
  'jag',
  'med',
  'och',
  'om',
  'pa',
  'som',
  'the',
  'when',
  'where',
  'with',
  'without',
  'from',
  'and',
  'an',
  'are',
  'can',
  'how',
  'is',
  'of',
  'to',
  'till',
  'vad',
  'vilka',
])

/**
 * The source corpus is Swedish, while the public plugin can be invoked in either language.
 * Keep the expansion intentionally small and source-domain-specific rather than translating
 * arbitrary sentences or sending a user query to a third party.
 */
const englishSearchAliases = new Map<string, readonly string[]>([
  ['account', ['konto']],
  ['chapter', ['kapitel']],
  ['citizenship', ['medborgarskapsprov']],
  ['democracy', ['demokratiska']],
  ['exam', ['medborgarskapsprov']],
  ['free', ['gratis']],
  ['government', ['regeringen']],
  ['governed', ['styrs']],
  ['human', ['manskliga']],
  ['next', ['nasta']],
  ['practice', ['ova', 'ovningsfragor', 'ovningsprov', 'ovningarna']],
  ['register', ['anmalan']],
  ['registration', ['anmalan']],
  ['rights', ['rattigheter']],
  ['sample', ['exempelfragor']],
  ['study', ['studie']],
  ['sweden', ['sverige']],
  ['test', ['medborgarskapsprov']],
])

function normalizedTokens(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !stopWords.has(token))
}

function expandSearchTokens(tokens: string[]) {
  return [...new Set(tokens.flatMap((token) => [token, ...(englishSearchAliases.get(token) ?? [])]))]
}

export function searchPublicDocuments(query: string) {
  const words = normalizedTokens(query)
  if (words.length === 0) return { results: [] }
  // A personal result cannot be answered by the public practice or account FAQs.
  const terms = words.join(' ')
  const personalResult = /\bmy (?:(?:account|practice|quiz|exam|test|citizenship|latest|last) ){0,3}(?:scores?|results?|progress)\b/.test(terms)
    || /\b(?:min|mitt|mina) (?:(?:senaste|egna|sparade) )?(?:poang|resultat|provresultat|ovningsresultat|framsteg)\b/.test(terms)
  if (personalResult && !words.includes('improve') && !words.includes('forbattra')) {
    // The title of the public progress FAQ includes "mina framsteg".
    const faq = publicDocuments.find((doc) =>
      doc.id.startsWith('faq:') && normalizedTokens(doc.title).join(' ') === terms,
    )
    return { results: faq ? [{ id: faq.id, title: faq.title, url: faq.url }] : [] }
  }
  // In "practice test" and "practice exam", practice already expands to övningsprov.
  // Expanding the second word to medborgarskapsprov would favour the official status page.
  const tokens = expandSearchTokens(words.filter((word, i) =>
    words[i - 1] !== 'practice' || (word !== 'test' && word !== 'exam'),
  ))
  const results = publicDocuments
    .map((document) => {
      const title = new Set(normalizedTokens(document.title))
      const description = new Set(normalizedTokens(document.description))
      const text = new Set(normalizedTokens(document.text))
      const score = tokens.reduce(
        (total, token) => total + (title.has(token) ? 8 : 0) + (description.has(token) ? 4 : 0) + (text.has(token) ? 1 : 0),
        0,
      )
      return { document, score }
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || left.document.title.localeCompare(right.document.title, 'sv'))
    .slice(0, MAX_RESULTS)
    .map(({ document }) => ({ id: document.id, title: document.title, url: document.url }))
  return { results }
}

function json(body: unknown, status: number, extraHeaders: HeadersInit = {}) {
  const headers = new Headers(extraHeaders)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('x-robots-tag', 'noindex')
  headers.set('content-security-policy', "default-src 'none'; frame-ancestors 'none'")
  return new Response(JSON.stringify(body), { status, headers })
}

async function readBoundedText(stream: ReadableStream<Uint8Array> | null, maximumBytes: number, signal: AbortSignal) {
  const reader = stream?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  const cancel = () => void reader.cancel().catch(() => undefined)
  try {
    while (true) {
      const next = await new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
        const onAbort = () => {
          cleanup()
          cancel()
          reject(new Error('Request timed out.'))
        }
        const cleanup = () => signal.removeEventListener('abort', onAbort)
        signal.addEventListener('abort', onAbort, { once: true })
        if (signal.aborted) return onAbort()
        reader.read().then(
          (value) => {
            cleanup()
            resolve(value)
          },
          (error: unknown) => {
            cleanup()
            reject(error)
          },
        )
      })
      if (next.done) return text + decoder.decode()
      bytes += next.value.byteLength
      if (bytes > maximumBytes) {
        cancel()
        throw new RangeError('Stream exceeds the configured limit.')
      }
      text += decoder.decode(next.value, { stream: true })
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // The stream may still be cancelling after an abort.
    }
  }
}

function rpcError(status: number, code: number, message: string, id: string | number | null = null) {
  return json({ jsonrpc: '2.0', id, error: { code, message } }, status)
}

function requestId(value: unknown): string | number | null {
  return typeof value === 'string' || typeof value === 'number' ? value : null
}

function parseHost(value: string | null) {
  if (!value || /[\s/\\@]/.test(value)) return undefined
  try {
    return new URL(`http://${value}`).hostname
  } catch {
    return undefined
  }
}

function allowedOrigin(origin: string, requestOrigin: string, local: boolean) {
  return origin === 'https://chatgpt.com' || origin === 'https://chat.openai.com' || (local && origin === requestOrigin)
}

type RateBucket = { startedAt: number; count: number }
let globalRateBucket: RateBucket = { startedAt: Date.now(), count: 0 }
const rateBuckets = new Map<string, RateBucket>()

function reserveRateLimit(request: Request, now = Date.now()) {
  if (now - globalRateBucket.startedAt >= RATE_WINDOW_MS) globalRateBucket = { startedAt: now, count: 0 }
  // With the shared budget spent nobody is admitted, so no source record or expiry timer is made.
  if (globalRateBucket.count >= MAX_REQUESTS_PER_ISOLATE) return false

  const source = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('origin') || 'anonymous'
  const bucket = rateBuckets.get(source)
  const fresh = !bucket || now - bucket.startedAt >= RATE_WINDOW_MS
  const current = fresh ? { startedAt: now, count: 0 } : bucket
  current.count += 1
  if (fresh && rateBuckets.size >= MAX_RATE_SOURCES) rateBuckets.clear()
  rateBuckets.set(source, current)
  // Expire identifying keys even if this source never makes another request.
  if (fresh) {
    const expiry = setTimeout(() => {
      if (rateBuckets.get(source) === current) rateBuckets.delete(source)
    }, RATE_WINDOW_MS)
    expiry.unref()
  }
  if (current.count > MAX_REQUESTS_PER_SOURCE) return false
  // Only admitted requests spend the shared budget, so one source that keeps sending after its
  // own limit cannot make every other caller on this instance get 429.
  globalRateBucket.count += 1
  return true
}

function withSafetyHeaders(response: Response, corsOrigin?: string) {
  const headers = new Headers(response.headers)
  headers.set('cache-control', 'no-store')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('x-robots-tag', 'noindex')
  headers.set('content-security-policy', "default-src 'none'; frame-ancestors 'none'")
  if (corsOrigin) {
    headers.set('access-control-allow-origin', corsOrigin)
    headers.set('access-control-expose-headers', 'mcp-protocol-version, mcp-session-id')
    headers.set('vary', 'Origin')
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function createServer() {
  const server = new McpServer(
    { name: 'provamedborgarskap', version: '1.1.0' },
    {
      instructions:
        'Use public study chapters, FAQs and the dated UHR status. Search accepts Swedish and common English citizenship-study terms. For the next exam or registration, fetch status:uhr and report its saved check date. Cite the returned canonical page and source URLs. Answer in the user\'s language while keeping Swedish source titles intact. Distinguish official UHR or Migrationsverket sources from descriptions of the site features. The service is read-only and cannot access quiz answers, progress, accounts, or private data. It cannot decide personal eligibility for citizenship or the test.',
    },
  )
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  }
  const meta = { securitySchemes: [{ type: 'noauth' }] }

  server.registerTool(
    'search',
    {
      title: 'Search public citizenship-study material',
      description:
        'Use this when the user wants public Swedish citizenship-study material or dated UHR exam information. Search accepts Swedish and common English terms, returns at most ten document IDs, titles and canonical page URLs, and does not search the web or private data. Use fetch with a result ID for source-linked text.',
      inputSchema: searchInputSchema.shape,
      outputSchema: searchOutputSchema.shape,
      annotations,
      _meta: meta,
    },
    async ({ query }) => {
      const result = searchOutputSchema.parse(searchPublicDocuments(query))
      return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] }
    },
  )
  server.registerTool(
    'fetch',
    {
      title: 'Fetch public citizenship-study material',
      description:
        'Use this when a search result needs its published text and sources, or when the user asks about the next Swedish citizenship exam or registration. Pass an ID from search, or status:uhr for dated UHR status. It never fetches arbitrary URLs and returns source URLs, dates and limitations. Sources for site features are Prova medborgarskap pages, not official guidance.',
      inputSchema: fetchInputSchema.shape,
      outputSchema: fetchOutputSchema.shape,
      annotations,
      _meta: meta,
    },
    async ({ id }) => {
      const document = documentsById.get(id as PublicDocument['id'])
      if (!document) {
        return { isError: true, content: [{ type: 'text', text: 'No public document exists for this ID.' }] }
      }
      const result = fetchOutputSchema.parse(document)
      return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] }
    },
  )
  return server
}

/** Public, stateless, read-only Streamable HTTP MCP endpoint. */
export async function handleCitizenshipMcp(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  const expectedHosts = local ? new Set(['localhost', '127.0.0.1']) : new Set(['provamedborgarskap.se'])
  const requestHost = parseHost(request.headers.get('host'))
  if (
    url.pathname !== ENDPOINT_PATH ||
    url.search ||
    url.username ||
    url.password ||
    !expectedHosts.has(url.hostname) ||
    !requestHost ||
    requestHost !== url.hostname
  ) {
    return rpcError(403, -32600, 'Invalid endpoint.')
  }

  const origin = request.headers.get('origin')
  if (origin && !allowedOrigin(origin, url.origin, local)) return rpcError(403, -32600, 'Origin not allowed.')
  const corsOrigin = origin ?? undefined

  if (request.method === 'OPTIONS') {
    return withSafetyHeaders(
      new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id',
        },
      }),
      corsOrigin,
    )
  }
  if (request.method !== 'POST') {
    return withSafetyHeaders(json({ error: 'Use MCP Streamable HTTP POST.' }, 405, { allow: 'POST, OPTIONS' }), corsOrigin)
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return withSafetyHeaders(rpcError(415, -32600, 'JSON content type required.'), corsOrigin)
  }
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (!Number.isFinite(contentLength) || contentLength > MAX_REQUEST_BYTES) {
    return withSafetyHeaders(rpcError(413, -32600, 'Request too large.'), corsOrigin)
  }

  if (!reserveRateLimit(request)) return withSafetyHeaders(rpcError(429, -32000, 'Rate limit exceeded.'), corsOrigin)

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  request.signal.addEventListener('abort', onAbort, { once: true })
  let body: string
  try {
    body = await readBoundedText(request.body, MAX_REQUEST_BYTES, controller.signal)
  } catch {
    clearTimeout(timeout)
    request.signal.removeEventListener('abort', onAbort)
    return withSafetyHeaders(
      controller.signal.aborted ? rpcError(503, -32603, 'Request timed out.') : rpcError(413, -32600, 'Request too large.'),
      corsOrigin,
    )
  }
  clearTimeout(timeout)
  request.signal.removeEventListener('abort', onAbort)
  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(body)
  } catch {
    return withSafetyHeaders(rpcError(400, -32700, 'Invalid JSON.'), corsOrigin)
  }
  if (!parsedBody || Array.isArray(parsedBody) || typeof parsedBody !== 'object') {
    return withSafetyHeaders(rpcError(400, -32600, 'Invalid request.'), corsOrigin)
  }
  const rpc = parsedBody as { jsonrpc?: unknown; method?: unknown; id?: unknown; params?: unknown }
  const id = requestId(rpc.id)
  if (rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string' || !allowedMethods.has(rpc.method)) {
    return withSafetyHeaders(rpcError(404, -32601, 'Method not found.', id), corsOrigin)
  }
  if (!rpc.method.startsWith('notifications/') && id === null) {
    return withSafetyHeaders(rpcError(400, -32600, 'Request ID required.'), corsOrigin)
  }
  if (rpc.method === 'tools/call') {
    const params = rpc.params as { name?: unknown; arguments?: unknown } | undefined
    if (!params || (params.name !== 'search' && params.name !== 'fetch')) {
      return withSafetyHeaders(rpcError(400, -32602, 'Unknown tool.', id), corsOrigin)
    }
    const schema = params.name === 'search' ? searchInputSchema : fetchInputSchema
    if (!schema.safeParse(params.arguments).success) {
      return withSafetyHeaders(rpcError(400, -32602, 'Invalid tool arguments.', id), corsOrigin)
    }
  }

  const server = createServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_REQUEST_BYTES,
  })
  try {
    await server.connect(transport)
    const response = await transport.handleRequest(
      new Request(request.url, { method: request.method, headers: request.headers }),
      { parsedBody },
    )
    const responseTimeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const responseText = await readBoundedText(response.body, MAX_RESPONSE_BYTES, responseTimeout)
    return withSafetyHeaders(new Response(responseText || null, { status: response.status, headers: response.headers }), corsOrigin)
  } catch {
    return withSafetyHeaders(rpcError(503, -32603, 'Service temporarily unavailable.', id), corsOrigin)
  } finally {
    await transport.close()
    await server.close()
  }
}
