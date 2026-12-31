import tailwindcss from '@tailwindcss/vite'
import { templateCompilerOptions } from '@tresjs/core'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt'],
  css: ['~/assets/main.css'],
  // Names stay short: <GlassPanel>, not <UiGlassPanel>.
  components: [{ path: '~/components', pathPrefix: false }],
  // The `use*` files of every part work everywhere without an import. The rest is imported by name.
  imports: { dirs: ['composables/*/use*.ts'] },
  typescript: { strict: true, tsConfig: { compilerOptions: { allowImportingTsExtensions: true }, exclude: ['../playground', '../.playground', '../.voice'] } },
  ignore: ['playground/**', '.playground/**', '.voice/**'],
  /** Each of these can be set in `.env`; the README explains them. */
  runtimeConfig: {
    companion: '',
    companionProject: '',
    companionModel: '',
    companionBrowser: '',
    companionAllow: '',
  },
  nitro: {
    experimental: {
      // @ts-expect-error Nitro reads this, but its types leave it out.
      websocket: true,
    },
  },
  vue: templateCompilerOptions.template,
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ['three', 'three/addons/geometries/RoundedBoxGeometry.js', 'three/addons/environments/RoomEnvironment.js', '@tresjs/core', 'gsap', '@lucide/vue', '@mediapipe/tasks-vision', '@mediapipe/tasks-vision/vision_wasm_module_internal.js'],
    },
    build: { chunkSizeWarningLimit: 1100 },
    // The recognizer for hands loads itself as a module.
    worker: { format: 'es' },
    server: { watch: { ignored: ['**/.playground/**', '**/playground/**', '**/.voice/**', '**/.data/**'] } },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'atelier',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'A calm workspace with a small companion who hands you what it makes.' },
        { name: 'theme-color', content: '#f5f1ed' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
})
