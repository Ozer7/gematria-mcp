// Local run: API_URL=http://localhost:8787 npx tsx src/local.ts
import { serve } from '@hono/node-server'
import { handle } from './app'
const env = { API_URL: process.env.API_URL ?? 'http://localhost:8787', API_KEY: process.env.API_KEY ?? 'MCON_368' }
serve({ fetch: (r) => handle(r, env), port: Number(process.env.PORT ?? 8788) }, (i) => console.log('mcp on', i.port))
