import adapter from '@sveltejs/adapter-vercel'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter({ runtime: 'nodejs24.x', maxDuration: 65 }),
      alias: { $lib: 'src/lib' },
      preprocess: vitePreprocess()
    })
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    restoreMocks: true
  }
})
