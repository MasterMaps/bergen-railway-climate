import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The app is hosted on its own, not by GeoService, and reads the instance's API across origins.
// `VITE_GEOSERVICE_URL` names the instance for a build; `npm run dev` forwards the API's paths to
// the instance `make run` starts on :8002, so the dev server needs no CORS.
const api = process.env.GEOSERVICE_API ?? 'http://127.0.0.1:8002'

export default defineConfig({
    base: './',
    plugins: [react()],
    server: {
        proxy: {
            '^/(profiles|features|datasets|tables|result|stac)(/|$)': { target: api, changeOrigin: false },
        },
    },
})
