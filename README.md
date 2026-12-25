# Tanach Gematria: API and MCP server

Look up any number, Hebrew word or name across all of Tanach, from a REST API or from Claude. MCON 368 homework.

| | URL |
|---|---|
| MCP server | `https://gematria-mcp.oriel101zer.workers.dev/mcp` |
| REST API | `https://gematria-api.oriel101zer.workers.dev` |

Both need the header `Authorization: Bearer MCON_368` and answer 401 without it.

## Connect it to Claude

Settings → Connectors → Add custom connector. Enter the MCP URL, choose API key as the sign-in method (a request header, `Authorization: Bearer`), and enter `MCON_368`. Then ask, for example:

- What is the gematria of משה, and what else in Tanach has the same value?
- The chosson is יצחק and the kallah is רבקה. Find phrases equal to their names together.
- What is a pasuk for the name דוד?

## Source text

The [Westminster Leningrad Codex](https://tanach.us) (public domain), from the [Open Scriptures Hebrew Bible](https://github.com/openscriptures/morphhb) files (CC BY 4.0), pinned to one commit. "Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb".

- Vowels and cantillation are stripped before counting.
- Where the written and read forms differ (ksiv and kri), the **written** form is indexed.
- Words joined by a maqaf count as separate words.
- Chapters and verses follow this edition. Its numbering differs from some printed editions in a few places, such as the Aseres Hadibros.

## Index

| Rows | |
|---|---|
| Whole verses | 23,213 |
| 1-word | 305,507 |
| 2-word | 282,294 |
| 3-word | 259,081 |
| 4-word (extra) | 235,874 |
| 5-word (extra) | 212,810 |
| **Total** | **1,318,779** |

The required part (verses and 1-3 words) is 870,095 rows. Sequences stay inside one verse. Every row in `occurrences` has its Hebrew text, its gematria and its verse; `verses` holds the book, chapter and verse. `texts` holds each of the 891,104 distinct texts once, with its value in every method, so searches are fast.

Standard gematria: א = 1 through ת = 400, final letters counted as regular letters.

## Ranking rule

Each distinct text appears once. Matches are ordered by:

1. **Whole verses first**, because a full pasuk with an exact value is the rarest and most quotable match.
2. **Then the most frequent**, so familiar words and phrases come before one-off fragments.
3. **Then Tanach order** of the first place it appears.

With `kollel=true`, exact values come before values one away. With a section or book filter, frequency is counted inside that part only. The source shown is the first place the text appears.

## REST API

| Endpoint | Returns |
|---|---|
| `GET /v1/search?q=` | A number, Hebrew word or name: its gematria and top 20 matches |
| `GET /v1/gematria?q=` | The value in all five methods, letter by letter |
| `GET /v1/combine?q=&q=` | The total of 2-10 names, and its matches |
| `GET /v1/compare?a=&b=` | Two texts compared in every method |
| `GET /v1/name-verses?name=` | Verses that start and end with a name's first and last letters |
| `GET /v1/verse?ref=Genesis 1:1` | One verse and its gematria |
| `GET /v1/occurrences?q=` | Every place a phrase of up to 5 words appears |
| `GET /v1/year?year=` or `?date=` | A Hebrew year, or the Hebrew date of a civil date, and matches |
| `GET /v1/books` | The 39 books |

Filters for search, combine and year: `method`, `section`, `book`, `words`, `kollel`, `limit`.

```
curl -G -H "Authorization: Bearer MCON_368" "https://gematria-api.oriel101zer.workers.dev/v1/search" --data-urlencode "q=משה"
```

## MCP tools

| Tool | What it does |
|---|---|
| `search_gematria` | Top matches for a number, word or name |
| `calculate_gematria` | Shows how a value is worked out, in five methods |
| `combine_names` | Adds names together and finds matches for the total |
| `compare_texts` | Checks whether two texts share a value |
| `find_name_verses` | Finds a pasuk for a name |
| `get_verse` | Looks up a verse and its gematria |
| `find_phrase` | Finds every place a phrase appears |
| `match_hebrew_year` | Matches a Hebrew year, or the Hebrew date of a civil date |
| `list_books` | Lists the books for filtering |

The MCP server uses stateless Streamable HTTP. It only calls the REST API over HTTP and has no database access.

## What I added (Part 4)

| Addition | What it is for |
|---|---|
| Four more methods: gadol, katan, siduri, atbash | Checking a gematria that does not work in the standard method |
| Im hakollel | The common custom of allowing a difference of one |
| 4- and 5-word sequences | Longer phrases that are easier to quote |
| Adding names | Simcha invitations and speeches: chosson + kallah, parents + child |
| Comparing two texts | Checking a claim such as אחד = אהבה |
| A pasuk for a name | The verse customarily said at the end of Shemoneh Esrei |
| Hebrew year and date | A pasuk for a birth year, anniversary or the current year |
| Filters by section, book and word count | Divrei Torah on one sefer, or single-word matches only |
| Verse lookup and phrase finder | Checking a source and following up on a match |

A match means two texts have the same number. It does not by itself show a connection in meaning.

## How it is built

`indexer/` (Python) → Neon Postgres → `api/` (Cloudflare Worker) → `mcp/` (separate Cloudflare Worker) → Claude

Run it locally:

```
git clone https://github.com/openscriptures/morphhb
python indexer/build_index.py morphhb/wlc data
DATABASE_URL=postgresql://... indexer/load.sh data
(cd api && npm ci && DATABASE_URL=postgresql://... npx tsx src/local.ts)      # port 8787
(cd mcp && npm ci && API_URL=http://localhost:8787 npx tsx src/local.ts)      # port 8788
node test.mjs
```

`test.mjs` checks the API and the MCP server, including requests with a missing or wrong key. The Deploy workflow runs it against the live servers.
