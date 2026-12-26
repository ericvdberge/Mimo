import tailwindcss from '@tailwindcss/vite'
import { templateCompilerOptions } from '@tresjs/core'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt'],
  css: ['~/assets/css/main.css'],
  // Names stay short: <GlassPanel>, not <UiGlassPanel>.
  components: [{ path: '~/components', pathPrefix: false }],
  typescript: { strict: true },
  vue: templateCompilerOptions.template,
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ['three', 'three/addons/geometries/RoundedBoxGeometry.js', 'three/addons/environments/RoomEnvironment.js', '@tresjs/core', 'gsap', '@lucide/vue'],
    },
    build: { chunkSizeWarningLimit: 1100 },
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
