import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],

  server: {
    proxy: {
      '/api/alerts': {
      target: 'https://vero-flight-deck.vercel.app',
      changeOrigin: true,
      },
      '/api/aircraft-history': {
      target: 'https://vero-flight-deck.vercel.app',
      changeOrigin: true,
      },
      '/api/aircraft-photo': {
        target: 'https://hexdb.io',
        changeOrigin: true,
        rewrite: (path) => {
          const url = new URL(path, 'http://localhost');
          const hex = url.searchParams.get('hex') ?? '';

          return `/api/v2/aircraft/${encodeURIComponent(hex)}`;
        },
      },
      '/api/aircraft': {
        target: 'https://api.adsb.lol',
        changeOrigin: true,
        rewrite: () => '/v2/point/27.6556/-80.4179/25',
      },
      "/api/metar": {
        target: "https://aviationweather.gov",
        changeOrigin: true,
        rewrite: () => "/api/data/metar?ids=KVRB&format=json",
      },
      "/api/taf": {
        target: "https://aviationweather.gov",
        changeOrigin: true,
        rewrite: () => "/api/data/taf?ids=KVRB&format=json",
      },
    },
  },
})
