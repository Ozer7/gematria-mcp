import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'

type Env = { API_URL: string; API_KEY: string }
type Params = Record<string, string | number | boolean | string[] | undefined>

const filters = {
  method: z.enum(['standard', 'gadol', 'katan', 'siduri', 'atbash']).optional()
    .describe('Counting method. Default standard (alef=1 ... tav=400, final letters as regular). gadol: finals are 500-900. katan: each letter reduced to 1-9. siduri: alef=1 ... tav=22. atbash: alef swaps with tav, and so on.'),
  section: z.enum(['Torah', 'Neviim', 'Ketuvim']).optional().describe('Only match inside this part of Tanach'),
  book: z.string().optional().describe('Only match inside this book, e.g. "Genesis", "Tehillim" or "בראשית"'),
  parsha: z.string().optional().describe('Only match inside this weekly Torah portion, e.g. "Vayechi", "Ki Teitzei" or "ויחי". One single parsha at a time, not a double one.'),
  words: z.number().int().min(1).max(60).optional().describe('Only matches with exactly this many words. Use 1 for single words. Sequences of 1-5 words and whole verses are indexed.'),
  kollel: z.boolean().optional().describe('true also accepts values one above or below (im hakollel). Exact matches still come first.'),
  limit: z.number().int().min(1).max(100).optional().describe('How many matches to return. Default 20.'),
}
const he = 'in Hebrew letters; transliterate English names to Hebrew first, and tell the user the spelling you used'

function build(env: Env) {
  const server = new McpServer({ name: 'gematria-finder', title: 'Gematria Finder', version: '2.0.0' }, {
    instructions: 'Gematria over all of Tanach. Always take values and sources from these tools instead of computing or recalling them. Matches are ranked: whole verses first, then words and phrases that end at a natural stop by the te’amim, then the rest, each by frequency. Quote the Hebrew text and its source, and use the verse_translation given (JPS 1917) when English helps; if it is null, say that any translation is your own. Pick the few matches that suit the question instead of listing all of them. A match is a numerical equality, not proof of a connection in meaning.',
  })
  async function call(path: string, params: Params) {
    const url = new URL(path, env.API_URL)
    for (const [k, v] of Object.entries(params))
      for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined) url.searchParams.append(k, String(x))
    // One more try if the API is unreachable or answers with a server error.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 700))
      try {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${env.API_KEY}` }, signal: AbortSignal.timeout(15_000) })
        const text = await res.text()
        if (res.ok) return { content: [{ type: 'text' as const, text }] }
        if (res.status >= 500) continue
        let msg = `The gematria API answered ${res.status}.`
        try { msg = JSON.parse(text).error ?? msg } catch {}
        return { isError: true, content: [{ type: 'text' as const, text: msg }] }
      } catch { /* try again */ }
    }
    return { isError: true, content: [{ type: 'text' as const, text: 'The gematria database is not answering right now. Try again in a moment.' }] }
  }
  const tool = (name: string, title: string, description: string, inputSchema: any, path: string, map: (a: any) => Params = (a) => a) =>
    server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } }, (a: any) => call(path, map(a)))

  tool('search_gematria', 'Search Tanach by gematria',
    'The main tool. Takes a number, a Hebrew word, or a name of one or more Hebrew words. Returns its gematria and the top 20 texts in Tanach with that value, each with its Hebrew text, source, number of occurrences, and its verse in Hebrew and English. Use it for "what is the gematria of X", "what in Tanach equals X" or "what equals 613". Use the filters for one parsha or book, single words, or another method.',
    { query: z.string().describe(`A number such as "613", or a word or name ${he}`), ...filters }, '/v1/search', ({ query, ...f }) => ({ q: query, ...f }))
  tool('calculate_gematria', 'Calculate a gematria',
    'Returns the value of a Hebrew text in all five methods, with each word and letter broken down. No Tanach matches. Use it to show how a value is worked out, or when only the number is wanted.',
    { text: z.string().describe(`Any text ${he}`) }, '/v1/gematria', (a) => ({ q: a.text }))
  tool('combine_names', 'Add names together and find matches',
    'Adds the gematria of 2-10 names or words, then returns the top Tanach texts equal to the total. Use it for any "X plus Y" question. To prepare for a wedding, bar mitzvah or birth, use plan_simcha instead, which does this and more.',
    { names: z.array(z.string()).min(2).max(10).describe(`Each name or word separately, ${he}`), ...filters }, '/v1/combine', ({ names, ...f }) => ({ q: names, ...f }))
  tool('plan_simcha', 'Gematrias for a simcha',
    'Everything for one celebration in one call. Give 1-6 names, and the Hebrew year or civil date if known. Returns each name with its gematria and 3 verses that start and end with its letters, the names added together with the top matches for the total, and the top matches for the year. Use it for a wedding, engagement, bar or bat mitzvah, birth or anniversary: a speech, an invitation or a benching card.',
    { names: z.array(z.string()).min(1).max(6).describe(`Each person separately, ${he}`), year: z.number().int().min(1).max(9999).optional().describe('Hebrew year, e.g. 5787'), date: z.string().optional().describe('Civil date as YYYY-MM-DD, instead of year'), limit: z.number().int().min(1).max(20).optional().describe('Matches for each total. Default 5.') }, '/v1/simcha')
  tool('find_acronym', 'Find roshei or sofei teivos',
    'Finds places in Tanach where the first letters (roshei teivos) or last letters (sofei teivos) of consecutive words spell a given Hebrew word or name. Returns the words that spell it, with their verses in Hebrew and English. Use it for "where is X hidden", acronym and roshei teivos questions, such as Elul in "Ani ledodi vedodi li". This goes by letters, not by gematria.',
    { word: z.string().describe(`The word or name to look for, 2 letters or more, ${he}`), letters: z.enum(['first', 'last']).optional().describe('first = roshei teivos (default), last = sofei teivos'), limit: filters.limit }, '/v1/acronym', (a) => ({ q: a.word, letters: a.letters, limit: a.limit }))
  tool('compare_texts', 'Compare two texts',
    'Compares two Hebrew texts in all five methods. Returns both sets of values, which methods make them equal, which make them equal within one (im hakollel), and the difference. Use it to check a claim that two words share a gematria.',
    { a: z.string().describe(`First text, ${he}`), b: z.string().describe(`Second text, ${he}`) }, '/v1/compare')
  tool('find_name_verses', 'Find a pasuk for a name',
    'Returns verses that begin with the first letter of a name and end with its last letter, the verses customarily said for a name at the end of Shemoneh Esrei. Verses containing the name come first, then Tehillim. This goes by letters, not by gematria. Use it for "what is my pasuk".',
    { name: z.string().describe(`One name, ${he}`), limit: filters.limit }, '/v1/name-verses')
  tool('get_verse', 'Look up a verse',
    'Returns one verse with vowels, its English translation, its gematria in all five methods, and the value of each word. Use it when the user names a verse, or to check a source before quoting it.',
    { reference: z.string().describe('Book chapter:verse, e.g. "Genesis 1:1", "Tehillim 23:1" or "בראשית 1:1"') }, '/v1/verse', (a) => ({ ref: a.reference }))
  tool('find_phrase', 'Find where a phrase appears',
    'Returns how many times an exact Hebrew phrase of 1-5 words appears in Tanach, and the verses. The spelling must match the written text, including prefixes. Use it to follow up on a match, or for "where does this phrase appear".',
    { phrase: z.string().describe('The exact phrase in Hebrew letters'), limit: filters.limit }, '/v1/occurrences', (a) => ({ q: a.phrase, limit: a.limit }))
  tool('match_hebrew_year', 'Match a Hebrew year',
    'Takes a Hebrew year, or a civil date that it converts to a Hebrew date. Returns the year in Hebrew letters and the top Tanach texts with that value, without the thousands (5787 counts as 787). Use it for a birth year, anniversary, simcha or "a pasuk for this year". Give year or date, not both.',
    { year: z.number().int().min(1).max(9999).optional().describe('Hebrew year, e.g. 5787'), date: z.string().optional().describe('Civil date as YYYY-MM-DD'), ...filters }, '/v1/year')
  tool('list_books', 'List the books and parshiyos',
    'Returns the 39 books with their Hebrew names, section, and number of chapters and verses, and the 54 parshiyos. Use it to find the exact name for a book or parsha filter.', {}, '/v1/books')
  return server
}

const json = (status: number, message: string, headers = {}) =>
  Response.json({ jsonrpc: '2.0', error: { code: status === 401 ? -32001 : -32000, message }, id: null }, { status, headers })

export async function handle(req: Request, env: Env): Promise<Response> {
  if (!env.API_KEY || req.headers.get('Authorization') !== `Bearer ${env.API_KEY}`)
    return json(401, 'Unauthorized. Send the header Authorization: Bearer <class key>.', { 'WWW-Authenticate': 'Bearer' })
  const path = new URL(req.url).pathname
  if (path !== '/mcp' && path !== '/') return json(404, 'The MCP endpoint is /mcp')
  if (req.method !== 'POST') return json(405, 'This server is stateless: send MCP messages with POST', { Allow: 'POST' })
  const server = build(env)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(req)
}
