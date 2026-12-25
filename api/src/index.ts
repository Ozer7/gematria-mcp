import { neon } from '@neondatabase/serverless'
import { createApp } from './app'

/** The database sleeps when idle, so a query gets two more tries if the connection fails. SQL errors are not retried. */
export async function retry<T>(run: () => Promise<T>, waits = [300, 1200]): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run() } catch (e: any) {
      if (e?.code || i >= waits.length) throw e
      await new Promise((r) => setTimeout(r, waits[i]))
    }
  }
}

export default createApp((env) => ({
  query: (text, params) => retry(() => neon(env.DATABASE_URL).query(text, params as any[]) as Promise<any[]>),
  key: env.API_KEY,
}))
