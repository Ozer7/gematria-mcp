// Checks a running API and MCP server: API=... MCP=... node test.mjs
const API = process.env.API ?? 'http://localhost:8787', MCP = process.env.MCP ?? 'http://localhost:8788/mcp'
const KEY = process.env.API_KEY ?? 'MCON_368'
let bad = 0
const ok = (name, cond, got) => { if (!cond) bad++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(got)?.slice(0, 400)) }
const get = async (p, h = { Authorization: `Bearer ${KEY}` }) => { const r = await fetch(API + p, { headers: h }); return [r.status, await r.json()] }
const s = (q) => '/v1/search?q=' + encodeURIComponent(q)
for (const [n, h] of [['no key', {}], ['wrong key', { Authorization: 'Bearer nope' }], ['key without Bearer', { Authorization: KEY }]])
  for (const p of ['/', s('26'), '/nothing']) { const [c] = await get(p, h); ok(`API ${n} ${p.slice(0, 12)} is 401`, c === 401, c) }
let [c, r] = await get(s('26'))
ok('26: 20 ranked matches, all 26, all sourced', c === 200 && r.matches.length === 20 && r.matches.every((m) => m.gematria === 26 && m.text && m.source.ref), r)
ok('26 has the Shem', r.matches.some((m) => m.text === 'יהוה'), r.matches?.map((m) => m.text))
;[c, r] = await get(s('2701')); ok('2701: Genesis 1:1 comes first', r.matches[0].source.ref === 'Genesis 1:1', r.matches?.[0])
;[c, r] = await get(s('אַהֲבָה')); ok('vowels are ignored: ahava = 13', r.gematria === 13 && r.matches.some((m) => m.text === 'אחד'), r)
;[c, r] = await get(s('משה בן עמרם')); ok('name = 345+52+350', r.gematria === 747 && r.type === 'name', r)
;[c, r] = await get(s('אברהם־יצחק')); ok('maqaf splits words', r.text === 'אברהם יצחק' && r.gematria === 456, r)
;[c, r] = await get(s('613') + '&section=Torah&words=2'); ok('filters', r.matches.length && r.matches.every((m) => m.words === 2 && ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'].includes(m.source.book)), r)
;[c, r] = await get(s('345') + '&book=Shemos&words=1'); ok('book alias', r.matches[0].text === 'משה' && r.matches[0].source.ref === 'Exodus 2:10', r.matches?.[0])
;[c, r] = await get(s('שלום') + '&method=gadol'); ok('gadol: shalom = 936', r.gematria === 936, r)
;[c, r] = await get('/v1/gematria?q=' + encodeURIComponent('שלום')); ok('all methods of shalom', JSON.stringify(r.values) === '{"standard":376,"gadol":936,"katan":16,"siduri":52,"atbash":' + (2 + 20 + 80 + 10) + '}', r)
;[c, r] = await get(s('26') + '&kollel=true&limit=100'); ok('kollel within 1, exact first', r.matches.every((m) => Math.abs(m.gematria - 26) <= 1) && r.matches[0].gematria === 26, r)
;[c, r] = await get('/v1/combine?q=' + encodeURIComponent('יצחק') + '&q=' + encodeURIComponent('רבקה')); ok('combine 208+307=515', r.total === 515 && r.matches.length > 0, r)
;[c, r] = await get('/v1/compare?a=' + encodeURIComponent('אחד') + '&b=' + encodeURIComponent('אהבה')); ok('compare', r.equal_in.includes('standard'), r)
;[c, r] = await get('/v1/name-verses?name=' + encodeURIComponent('אברהם')); ok('name verses', r.verses[0].contains_name && r.total_matches > 0, r)
;[c, r] = await get('/v1/verse?ref=' + encodeURIComponent('Devarim 6:4')); ok('Shema = 1118', r.gematria === 1118, r)
;[c, r] = await get('/v1/verse?ref=' + encodeURIComponent('שמואל א 1:1')); ok('Hebrew book name', r.source?.ref === 'I Samuel 1:1', r)
;[c, r] = await get('/v1/occurrences?q=' + encodeURIComponent('וידבר יהוה אל משה לאמר')); ok('occurrences', r.total_occurrences > 60 && r.verses.length === 20, r)
;[c, r] = await get('/v1/year?date=2026-12-25'); ok('Hebrew date', r.hebrew_date === '15 Tevet 5787' && r.written === 'תשפ״ז' && r.matches[0].gematria === 787, [r.hebrew_date, r.written])
;[c, r] = await get('/v1/verse?ref=' + encodeURIComponent('Exodus 20:17')); ok('English lines up in the Ten Commandments', /not covet/.test(r.translation) && r.source.parsha === 'Yitro', r)
;[c, r] = await get('/v1/verse?ref=' + encodeURIComponent('Malachi 3:23')); ok('a missing translation is null', c === 200 && r.translation === null, r)
;[c, r] = await get(s('613')); ok('scraps rank below natural phrases', r.matches.some((m) => m.text === 'יהוה אלהי ישראל') && !r.matches.some((m) => m.text === 'וראה את'), r.matches?.map((m) => m.text))
for (const p of ['Vayechi', 'Parshas Vayechi', 'ויחי']) { [c, r] = await get(s('26') + '&parsha=' + encodeURIComponent(p)); ok('parsha filter: ' + p, r.matches?.length && r.matches.every((m) => m.source.parsha === 'Vayechi'), r) }
;[c, r] = await get('/v1/acronym?q=' + encodeURIComponent('אלול')); ok('roshei teivos: Elul', r.matches.some((m) => m.source.ref === 'Song of Songs 6:3' && m.text === 'אני לדודי ודודי לי'), r)
;[c, r] = await get('/v1/acronym?letters=last&q=' + encodeURIComponent('אמת')); ok('sofei teivos: emes', r.matches.some((m) => m.source.ref === 'Genesis 1:1' && m.text === 'ברא אלהים את'), r.matches?.[0])
;[c, r] = await get('/v1/simcha?names=' + encodeURIComponent('יצחק') + '&names=' + encodeURIComponent('רבקה') + '&year=5787'); ok('simcha', r.names_total === 515 && r.people.length === 2 && r.people[0].name_verses.length && r.year_matches.matches.length === 5, r)
;[c, r] = await get('/v1/books'); ok('39 books', r.books.length === 39, r)
for (const p of ['/v1/search', s('abc'), s('0'), s('-5'), s('1.5'), s('26') + '&method=x', s('26') + '&book=Mark', s('26') + '&limit=1000', s('26') + '&parsha=Narnia', '/v1/acronym?q=' + encodeURIComponent('א'), '/v1/simcha?year=5787', '/v1/verse?ref=x', '/v1/year?date=2026-02-30', '/v1/combine?q=' + encodeURIComponent('א'), s("א'; DROP TABLE verses")])
  { [c, r] = await get(p); ok('400 with a message: ' + decodeURIComponent(p), c === 400 && r.error, [c, r]) }
;[c, r] = await get('/v1/verse?ref=' + encodeURIComponent('Genesis 99:1')); ok('404 for a missing verse', c === 404, c)
;[c, r] = await get(s('999999')); ok('no matches gives an empty list', c === 200 && r.matches.length === 0, r)

const rpc = async (method, params, auth = `Bearer ${KEY}`) => {
  const res = await fetch(MCP, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(auth && { Authorization: auth }) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  return [res.status, await res.json()]
}
const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }
;[c] = await rpc('initialize', init, ''); ok('MCP no key is 401', c === 401, c)
;[c] = await rpc('tools/list', {}, 'Bearer nope'); ok('MCP wrong key is 401', c === 401, c)
c = (await fetch(MCP)).status; ok('MCP GET without key is 401', c === 401, c)
;[c, r] = await rpc('initialize', init); ok('MCP initialize', c === 200 && r.result?.serverInfo, r)
;[c, r] = await rpc('tools/list', {}); ok('MCP lists 11 tools', r.result?.tools?.length === 11, r)
const calls = { search_gematria: { query: 'חי', words: 1 }, calculate_gematria: { text: 'תורה' }, combine_names: { names: ['יצחק', 'רבקה'] }, compare_texts: { a: 'אחד', b: 'אהבה' }, find_name_verses: { name: 'דוד' }, plan_simcha: { names: ['יצחק', 'רבקה'], year: 5787 }, find_acronym: { word: 'אלול' }, get_verse: { reference: 'Tehillim 23:1' }, find_phrase: { phrase: 'כי לעולם חסדו' }, match_hebrew_year: { year: 5787 }, list_books: {} }
for (const [name, args] of Object.entries(calls)) { [c, r] = await rpc('tools/call', { name, arguments: args }); ok('MCP ' + name, c === 200 && r.result && !r.result.isError, r) }
;[c, r] = await rpc('tools/call', { name: 'search_gematria', arguments: { query: 'hello' } }); ok('MCP passes API errors on', r.result?.isError && /Hebrew letters/.test(r.result.content[0].text), r)
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0)
