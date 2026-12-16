import { bindings, defineConfig, triggers } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'helpdesk',
    compatibilityDate: '2026-11-03',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'worker.ts',
    assets: {
      runWorkerFirst: true,
    },
    triggers: [
      triggers.scheduled({
        schedule: '17 * * * *',
      }),
      triggers.queue({
        deadLetterQueue: 'helpdesk-dead-letters',
        maxBatchSize: 10,
        maxBatchTimeout: 1,
        maxRetries: 5,
        name: 'helpdesk-jobs',
      }),
    ],
    domains: [],
    env: {
      ENVIRONMENT: bindings.text('production'),
      ACCESS_TEAM: bindings.text(''),
      ACCESS_AUDIENCE: bindings.text(''),
      SENDING_DOMAINS: bindings.text(''),
      DB: bindings.d1({
        name: 'helpdesk',
      }),
      RAW: bindings.r2({
        name: 'helpdesk-mail',
      }),
      EMAIL: bindings.sendEmail({}),
      JOBS: bindings.queue({
        name: 'helpdesk-jobs',
      }),
      ASSETS: bindings.assets(),
    },
  },
})
