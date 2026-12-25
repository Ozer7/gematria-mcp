import { Hono } from 'hono'
import { METHODS, type Method, base, cleanHebrew, hebrewNumeral, values } from './gematria'

export type Query = (sql: string, params: unknown[]) => Promise<any[]>
type Deps = { query: Query; key: string }
class BadRequest extends Error {}
class NotFound extends Error {}
const TOP = 20

const ref = (r: any) => ({
  ref: `${r.book} ${r.chapter}:${r.verse}`,
  ref_he: `${r.book_he} ${hebrewNumeral(r.chapter)} ${hebrewNumeral(r.verse)}`,
  book: r.book, chapter: r.chapter, verse: r.verse,
})

type Filters = { method: Method; section?: string; book?: string; words?: number; kollel: boolean; limit: number }

/** The ranking rule lives here: whole verses, then most frequent, then Tanach order. */
async function matches(query: Query, value: number, f: Filters, sameAs?: string) {
  const col = f.method // checked against METHODS, so safe to place in the SQL
  const params: unknown[] = [f.kollel ? [value - 1, value, value + 1] : [value]]
  const p = (v: unknown) => `$${params.push(v)}`
  const byWords = f.words ? `AND t.words = ${p(f.words)}` : ''
  const cols = 'v.book, v.book_he, v.chapter, v.verse, v.text_nikud'
  let sql: string
  if (f.section || f.book) {
    const where = [f.section && `v.section = ${p(f.section)}`, f.book && `v.book = ${p(f.book)}`].filter(Boolean).join(' AND ')
    // Frequency and first source are counted inside the chosen part of Tanach.
    sql = `WITH m AS (
        SELECT t.id, t.text, t.words, bool_or(o.is_verse) AS is_verse, t.${col} AS value,
          count(DISTINCT (o.verse_id, o.position))::int AS occurrences,
          min(ARRAY[o.verse_id, o.position::int]) AS first
        FROM texts t JOIN occurrences o ON o.text_id = t.id JOIN verses v ON v.id = o.verse_id
        WHERE t.${col} = ANY($1::int[]) ${byWords} AND ${where} GROUP BY t.id)
      SELECT m.*, ${cols}, (count(*) OVER ())::int AS total FROM m JOIN verses v ON v.id = m.first[1]
      ORDER BY abs(m.value - ${p(value)}::int), m.is_verse DESC, m.occurrences DESC, m.first, m.words LIMIT ${p(f.limit)}`
  } else {
    sql = `SELECT t.text, t.words, t.is_verse, t.occurrences, t.${col} AS value, ${cols}, (count(*) OVER ())::int AS total
      FROM texts t JOIN verses v ON v.id = t.first_verse_id
      WHERE t.${col} = ANY($1::int[]) ${byWords}
      ORDER BY abs(t.${col} - ${p(value)}::int), t.is_verse DESC, t.occurrences DESC, t.first_verse_id, t.first_position, t.words
      LIMIT ${p(f.limit)}`
  }
  const rows = await query(sql, params)
  return {
    total_matches: rows[0]?.total ?? 0,
    matches: rows.map((r, i) => ({
      rank: i + 1, text: r.text, gematria: r.value, words: r.words,
      type: r.is_verse ? 'whole verse' : 'phrase', occurrences: r.occurrences,
      ...(sameAs === r.text && { same_as_query: true }),
      source: ref(r), verse_text: r.text_nikud,
    })),
  }
}

export function createApp(deps: (env: any) => Deps) {
  const app = new Hono<{ Variables: { d: Deps } }>()

  app.use('*', async (c, next) => {
    const d = deps(c.env)
    if (!d.key || c.req.header('Authorization') !== `Bearer ${d.key}`)
      return c.json({ error: 'Unauthorized. Send the header Authorization: Bearer <class key>.' }, 401, { 'WWW-Authenticate': 'Bearer' })
    c.set('d', d)
    await next()
  })
  app.onError((e, c) => {
    if (e instanceof BadRequest) return c.json({ error: e.message }, 400)
    if (e instanceof NotFound) return c.json({ error: e.message }, 404)
    console.error(e)
    return c.json({ error: 'Internal error' }, 500)
  })
  app.notFound((c) => c.json({ error: 'No such endpoint. GET / lists them.' }, 404))

  const hebrew = (s: string | undefined, name: string) => {
    if (!s?.trim()) throw new BadRequest(`Missing parameter: ${name}`)
    const t = cleanHebrew(s)
    if (!t) throw new BadRequest(`${name} must be written in Hebrew letters. Got: ${s}`)
    if (/[a-z0-9]/i.test(s)) throw new BadRequest(`${name} mixes Hebrew letters with Latin letters or digits. Got: ${s}`)
    if (t.length > 1000) throw new BadRequest(`${name} is too long (1000 letters at most)`)
    return t
  }
  const int = (s: string | undefined, name: string, min: number, max: number) => {
    if (s === undefined || s === '') return undefined
    const n = Number(s)
    if (!Number.isInteger(n) || n < min || n > max) throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`)
    return n
  }
  async function bookName(q: Query, s: string) {
    const en = s.trim().toLowerCase().replace(/^1(st)? /, 'i ').replace(/^2(nd)? /, 'ii ')
    const [r] = await q(`SELECT book FROM verses WHERE lower(book) = $1 OR ($2 <> '' AND book_he = $2) LIMIT 1`, [ALIASES[en] ?? en, cleanHebrew(s)])
    if (!r) throw new BadRequest(`Unknown book: ${s}. GET /v1/books lists the names.`)
    return r.book as string
  }
  async function filters(c: any): Promise<Filters> {
    const method = (c.req.query('method') || 'standard') as Method
    if (!METHODS.includes(method)) throw new BadRequest(`method must be one of: ${METHODS.join(', ')}`)
    const sec = c.req.query('section')
    const section = sec && ({ torah: 'Torah', neviim: 'Neviim', ketuvim: 'Ketuvim' } as any)[sec.toLowerCase()]
    if (sec && !section) throw new BadRequest('section must be Torah, Neviim or Ketuvim')
    const book = c.req.query('book')
    return {
      method, section, book: book ? await bookName(c.get('d').query, book) : undefined,
      words: int(c.req.query('words'), 'words', 1, 60), kollel: c.req.query('kollel') === 'true',
      limit: int(c.req.query('limit'), 'limit', 1, 100) ?? TOP,
    }
  }

  app.get('/', (c) => c.json({
    name: 'Tanach Gematria API',
    ranking: 'Whole verses first, then the most frequent text, then Tanach order. Each distinct text appears once.',
    filters: { method: METHODS, section: ['Torah', 'Neviim', 'Ketuvim'], book: 'English or Hebrew name', words: 'exact word count', kollel: 'true also accepts values 1 above or below', limit: '1-100, default 20' },
    endpoints: {
      '/v1/search?q=': 'a number, Hebrew word or name: its gematria and top 20 matches (takes the filters)',
      '/v1/gematria?q=': 'the value of a text in every method, letter by letter',
      '/v1/combine?q=&q=': 'add up 2-10 names or words, and match the total (takes the filters)',
      '/v1/compare?a=&b=': 'compare two texts in every method',
      '/v1/name-verses?name=': 'verses that start and end with the same letters as a name',
      '/v1/verse?ref=': 'one verse with its gematria, e.g. Genesis 1:1',
      '/v1/occurrences?q=': 'every place a 1-5 word phrase appears',
      '/v1/year?year= or ?date=': 'a Hebrew year (or the Hebrew date of a civil date) and matches for it (takes the filters)',
      '/v1/books': 'the 39 books',
    },
  }))

  app.get('/v1/search', async (c) => {
    const { query } = c.get('d')
    const q = c.req.query('q')?.trim()
    if (!q) throw new BadRequest('Missing parameter: q (a number, a Hebrew word, or a name in Hebrew)')
    const f = await filters(c)
    const digits = q.replace(/,/g, '')
    if (/^[-+]?\d+(\.\d+)?$/.test(digits)) {
      const n = int(digits, 'q', 1, 1_000_000)!
      return c.json({ query: q, type: 'number', method: f.method, gematria: n, ...(await matches(query, n, f)) })
    }
    const text = hebrew(q, 'q')
    const v = values(text)
    return c.json({ query: q, type: text.includes(' ') ? 'name' : 'word', text, method: f.method, gematria: v[f.method], all_methods: v, ...(await matches(query, v[f.method], f, text)) })
  })

  app.get('/v1/gematria', (c) => {
    const text = hebrew(c.req.query('q'), 'q')
    return c.json({
      text, values: values(text),
      words: text.split(' ').map((w) => ({ word: w, standard: values(w).standard, letters: [...w].map((l) => ({ letter: l, value: values(l).standard })) })),
    })
  })

  app.get('/v1/combine', async (c) => {
    const terms = (c.req.queries('q') ?? []).map((t) => hebrew(t, 'q'))
    if (terms.length < 2 || terms.length > 10) throw new BadRequest('Send 2 to 10 q parameters, one for each name or word')
    const f = await filters(c)
    const parts = terms.map((text) => ({ text, gematria: values(text)[f.method] }))
    const total = parts.reduce((s, p) => s + p.gematria, 0)
    return c.json({ method: f.method, parts, total, ...(await matches(c.get('d').query, total, f)) })
  })

  app.get('/v1/compare', (c) => {
    const a = hebrew(c.req.query('a'), 'a'), b = hebrew(c.req.query('b'), 'b')
    const va = values(a), vb = values(b)
    return c.json({
      a: { text: a, values: va }, b: { text: b, values: vb },
      equal_in: METHODS.filter((m) => va[m] === vb[m]),
      equal_with_kollel_in: METHODS.filter((m) => Math.abs(va[m] - vb[m]) === 1),
      standard_difference: va.standard - vb.standard, standard_sum: va.standard + vb.standard,
    })
  })

  app.get('/v1/name-verses', async (c) => {
    const name = hebrew(c.req.query('name'), 'name')
    const limit = int(c.req.query('limit'), 'limit', 1, 100) ?? TOP
    const first = base(name[0]), last = base(name.at(-1)!)
    const rows = await c.get('d').query(
      `SELECT *, position(' ' || $3 || ' ' IN ' ' || text || ' ') > 0 AS has_name, (count(*) OVER ())::int AS total
       FROM verses WHERE first_letter = $1 AND last_letter = $2
       ORDER BY has_name DESC, (book = 'Psalms') DESC, id LIMIT $4`, [first, last, name, limit])
    return c.json({
      name, starts_with: first, ends_with: last, total_matches: rows[0]?.total ?? 0,
      order: 'Verses containing the name first, then Tehillim, then Tanach order',
      verses: rows.map((r) => ({ text: r.text_nikud, gematria: r.gematria, contains_name: r.has_name, source: ref(r) })),
    })
  })

  app.get('/v1/verse', async (c) => {
    const m = c.req.query('ref')?.trim().match(/^(.+?)\s+(\d+)\s*[:.\s]\s*(\d+)$/)
    if (!m) throw new BadRequest('ref must look like: Genesis 1:1')
    const { query } = c.get('d')
    const book = await bookName(query, m[1])
    const [r] = await query('SELECT * FROM verses WHERE book = $1 AND chapter = $2 AND verse = $3',
      [book, int(m[2], 'chapter', 1, 999), int(m[3], 'verse', 1, 999)])
    if (!r) throw new NotFound(`${book} has no verse ${m[2]}:${m[3]}`)
    return c.json({
      source: ref(r), section: r.section, text: r.text, text_nikud: r.text_nikud, gematria: r.gematria, all_methods: values(r.text),
      words: r.text.split(' ').map((w: string) => ({ word: w, gematria: values(w).standard })),
    })
  })

  app.get('/v1/occurrences', async (c) => {
    const text = hebrew(c.req.query('q'), 'q')
    const limit = int(c.req.query('limit'), 'limit', 1, 100) ?? TOP
    const rows = await c.get('d').query(
      `SELECT v.*, x.total FROM (
         SELECT DISTINCT o.verse_id, t.occurrences AS total FROM texts t JOIN occurrences o ON o.text_id = t.id WHERE t.text = $1
         ORDER BY o.verse_id LIMIT $2) x JOIN verses v ON v.id = x.verse_id ORDER BY v.id`, [text, limit])
    return c.json({
      text, gematria: values(text).standard, total_occurrences: rows[0]?.total ?? 0,
      ...(text.split(' ').length > 5 && { note: 'Only sequences of up to 5 words, and whole verses, are indexed.' }),
      verses: rows.map((r) => ({ text: r.text_nikud, source: ref(r) })),
    })
  })

  app.get('/v1/year', async (c) => {
    const f = await filters(c)
    let year = int(c.req.query('year'), 'year', 1, 9999)
    let hebrew_date: string | undefined
    const date = c.req.query('date')
    if (date) {
      const d = new Date(date + 'T12:00:00Z')
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(+d) || d.toISOString().slice(0, 10) !== date) throw new BadRequest('date must be a real date written YYYY-MM-DD')
      const parts = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).formatToParts(d)
      const get = (t: string) => parts.find((p) => p.type === t)!.value
      year = Number(get('year')); hebrew_date = `${get('day')} ${get('month')} ${year}`
    }
    if (!year) throw new BadRequest('Send year (e.g. 5787) or date (YYYY-MM-DD)')
    const short = year % 1000 || year
    return c.json({
      year, ...(hebrew_date && { hebrew_date, note: 'After sunset, the Hebrew date is the next day.' }),
      written: hebrewNumeral(short), gematria: short, method: f.method, ...(await matches(c.get('d').query, short, f)),
    })
  })

  app.get('/v1/books', async (c) => c.json({
    books: await c.get('d').query(`SELECT book, book_he, section, max(chapter)::int AS chapters, count(*)::int AS verses
      FROM verses GROUP BY book_order, book, book_he, section ORDER BY book_order`, []),
  }))
  return app
}

const ALIASES: Record<string, string> = {
  bereishis: 'genesis', bereshit: 'genesis', bereishit: 'genesis', shemos: 'exodus', shemot: 'exodus', vayikra: 'leviticus',
  bamidbar: 'numbers', devarim: 'deuteronomy', yehoshua: 'joshua', shoftim: 'judges',
  'shmuel i': 'i samuel', 'shmuel ii': 'ii samuel', 'melachim i': 'i kings', 'melachim ii': 'ii kings', yeshaya: 'isaiah', yeshayahu: 'isaiah',
  yirmiyahu: 'jeremiah', yechezkel: 'ezekiel', hoshea: 'hosea', yoel: 'joel', ovadiah: 'obadiah', yonah: 'jonah', michah: 'micah',
  nachum: 'nahum', chavakuk: 'habakkuk', tzefaniah: 'zephaniah', chaggai: 'haggai',
  tehillim: 'psalms', tehilim: 'psalms', psalm: 'psalms', mishlei: 'proverbs', iyov: 'job', 'shir hashirim': 'song of songs',
  eichah: 'lamentations', eicha: 'lamentations', koheles: 'ecclesiastes', kohelet: 'ecclesiastes', ester: 'esther', nechemiah: 'nehemiah',
  'divrei hayamim i': 'i chronicles', 'divrei hayamim ii': 'ii chronicles',
}
