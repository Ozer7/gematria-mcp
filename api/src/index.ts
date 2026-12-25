import { neon } from '@neondatabase/serverless'
import { createApp } from './app'

export default createApp((env) => ({
  query: (text, params) => neon(env.DATABASE_URL).query(text, params as any[]) as Promise<any[]>,
  key: env.API_KEY,
}))
