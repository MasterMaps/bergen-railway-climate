import createClient from 'openapi-fetch'
import type { paths } from './schema'

// The instance's address for a build; empty in development, where Vite forwards the API's paths.
export const baseUrl = import.meta.env.VITE_GEOSERVICE_URL ?? ''
export const api = createClient<paths>({ baseUrl })

export const PROFILE = 'kommune_climate'
export const COLLECTION = 'bergen_line_kommuner'
