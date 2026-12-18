import { defineConfig } from 'orval'

export default defineConfig({
  takmirin: {
    input: '../../packages/openapi/openapi.yaml',
    output: {
      target: 'src/lib/api-generated',
      schemas: 'src/lib/api-generated/model',
      mode: 'tags-split',
      client: 'react-query',
      baseUrl: '/api/v1',
      clean: true,
      override: {
        mutator: { path: 'src/lib/api-mutator.ts', name: 'apiMutator' },
      },
    },
  },
})
