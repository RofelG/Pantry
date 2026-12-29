import { readFileSync } from 'node:fs'

/** Reads NAME, or the file named by NAME_FILE (Docker secrets). */
function env(name: string): string | undefined {
  const file = process.env[`${name}_FILE`]
  return (file ? readFileSync(file, 'utf8') : process.env[name])?.trim() || undefined
}

function required(name: string): string {
  const value = env(name)
  if (!value) {
    console.error(`Missing required setting ${name}. See .env.example.`)
    process.exit(1)
  }
  return value
}

export const config = {
  grocyUrl: required('GROCY_URL').replace(/\/+$/, '').replace(/\/api$/, ''),
  apiKey: required('GROCY_API_KEY'),
  password: required('APP_PASSWORD'),
  publicUrl: (env('PUBLIC_URL') ?? 'http://localhost:3080').replace(/\/+$/, ''),
  port: Number(env('PORT') ?? 3080),
  dataDir: env('DATA_DIR') ?? './data',
  clientIpHeader: env('CLIENT_IP_HEADER')?.toLowerCase(),
  insecureCookie: env('ALLOW_INSECURE_COOKIE') === 'true',
}

if (config.password.length < 12) {
  console.error('APP_PASSWORD must be at least 12 characters: it protects your whole Grocy.')
  process.exit(1)
}
