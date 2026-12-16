import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import { bindings } from 'cf/config'
import { build, defineConfig } from 'vite'

export default defineConfig(({ command, mode }) => {
  const local = command === 'serve' && mode === 'development'
  const state = process.env.HELPDESK_TEST_STATE
  return {
    publicDir: './public',
    resolve: { alias: { '@/components': resolve('dist/components') } },
    plugins: [
      {
        name: 'helpdesk-components',
        async buildStart() {
          if (command === 'build' && this.environment.name === 'client') return
          // Tests start cf dev after pnpm build. Rebuilding here would rewrite
          // public/components and dist/components while other test files read them.
          if (state) return
          // The Deploy button invokes cf build directly. Compile the browser and SSR
          // components before the Worker resolves its imports.
          await build({ configFile: 'vite.components.ts' })
          execFileSync(resolve('node_modules/.bin/unocss'), {
            stdio: 'inherit',
          })
        },
      },
      cloudflare({
        types: { includeRuntime: false },
        inspectorPort: false,
        remoteBindings: false,
        persistState: state ? { path: state } : true,
        config: local
          ? ({ worker, ...rest }) => ({
              ...rest,
              worker: {
                ...worker,
                entrypoint:
                  process.env.HELPDESK_TEST_EXTENSIONS === 'on'
                    ? 'tests/mail-flow-worker.ts'
                    : worker.entrypoint,
                env: {
                  ...worker.env,
                  // cf d1 migrations requires a UUID even for local simulations.
                  DB: bindings.d1({
                    id: '00000000-0000-4000-8000-000000000001',
                  }),
                  ENVIRONMENT: bindings.text('local'),
                  LOCAL_OPERATOR: bindings.text('operator@example.com'),
                  // The mail flow test registers a full address, so it leaves
                  // the sending domains empty.
                  SENDING_DOMAINS: bindings.text(state ? '' : 'example.com'),
                },
              },
            })
          : undefined,
      }),
    ],
  }
})
