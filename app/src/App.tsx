import { useEffect, useState } from 'react'
import { ElevationProfile } from './ElevationProfile'
import { useStationSlug } from './pages'
import { loadRoute, type Route } from './route'
import { RouteMap } from './RouteMap'
import { StationNav } from './StationNav'
import { StationPage } from './StationPage'
import { StationTable } from './StationTable'

export function App() {
    const [error, setError] = useState<string>()
    const [route, setRoute] = useState<Route>()
    // The position along the line, in km from Bergen, that the map, the chart and the table all mark.
    const [hoverKm, setHoverKm] = useState<number | null>(null)
    const slug = useStationSlug()
    const station = route?.stations.find((candidate) => candidate.slug === slug)

    useEffect(() => {
        loadRoute()
            .then(setRoute)
            .catch((reason: unknown) => setError(String(reason)))
    }, [])

    if (error) return <p role="alert">{error}</p>
    if (!route) return <p>Loading the line and its elevation...</p>
    if (station) {
        return (
            <main>
                <StationNav route={route} station={station} />
                <StationPage station={station} />
            </main>
        )
    }
    return (
        <main>
            <h1 style={{ margin: '8px 0 12px' }}>Climate along the Bergen Line</h1>
            {slug && <p role="alert">No station named {slug} on the line.</p>}
            {/* What is left of the window for the map once the chart and the table's header fit below it. */}
            <div style={{ height: 'clamp(260px, calc(100vh - 500px), 600px)' }}>
                <RouteMap route={route} hoverKm={hoverKm} onHover={setHoverKm} />
            </div>
            <ElevationProfile route={route} hoverKm={hoverKm} onHover={setHoverKm} />
            <StationTable route={route} hoverKm={hoverKm} onHover={setHoverKm} />
        </main>
    )
}
