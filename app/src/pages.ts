import { useEffect, useState } from 'react'
import type { Station } from './route'

// The app's pages live in the address's hash, so any static host serves them: `#/` and
// `#/stations/<slug>`.
export const stationHref = (station: Station) => `#/stations/${encodeURIComponent(station.slug)}`
export const overviewHref = '#/'

/** The slug of the station whose page the address names, or null on the overview. */
export function useStationSlug(): string | null {
    const [hash, setHash] = useState(window.location.hash)
    useEffect(() => {
        const changed = () => {
            setHash(window.location.hash)
            window.scrollTo(0, 0)
        }
        window.addEventListener('hashchange', changed)
        return () => window.removeEventListener('hashchange', changed)
    }, [])
    const match = /^#\/stations\/(.+)$/.exec(hash)
    return match?.[1] ? decodeURIComponent(match[1]) : null
}

export function openStation(station: Station) {
    window.location.hash = stationHref(station)
}
