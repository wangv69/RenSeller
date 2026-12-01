import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'

it.each([
  ['', 'http://127.0.0.1:8000'],
  ['http://localhost:8123', 'http://localhost:8123'],
])('routes development API requests with DEV_API_PROXY_TARGET=%j', (value, target) => {
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { loadConfigFromFile } from 'vite'
    const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' }, 'vite.config.ts')
    const proxy = config.server.proxy['/api/']
    console.log(JSON.stringify({ target: proxy.target, route: proxy.rewrite('/api/listings/photo-draft') }))
  `,
    ],
    { encoding: 'utf8', env: { ...process.env, DEV_API_PROXY_TARGET: value } },
  )
  expect(JSON.parse(output)).toEqual({ target, route: '/listings/photo-draft' })
})
