// Local run against any Postgres: DATABASE_URL=... npx tsx src/local.ts
import { serve } from '@hono/node-server'
import pg from 'pg'
import { createApp } from './app'
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const app = createApp(() => ({ query: async (t, p) => (await pool.query(t, p as any[])).rows, key: process.env.API_KEY ?? 'MCON_368' }))
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, (i) => console.log('api on', i.port))
