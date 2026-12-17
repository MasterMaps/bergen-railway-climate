import { useEffect, useState } from 'react'
import { ElevationProfile } from './ElevationProfile'
import { loadRoute, type Route } from './route'
import { RouteMap } from './RouteMap'
import { StationTable } from './StationTable'

export function App() {
    const [error, setError] = useState<string>()
    const [route, setRoute] = useState<Route>()
    // The position along the line, in km from Bergen, that the map, the chart and the table all mark.
    const [hoverKm, setHoverKm] = useState<number | null>(null)

    useEffect(() => {
        loadRoute()
            .then(setRoute)
            .catch((reason: unknown) => setError(String(reason)))
    }, [])

    return (
        <main>
            <h1>Climate along the Bergen Line</h1>
            {error && <p role="alert">{error}</p>}
            {route ? (
                <>
                    <RouteMap route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                    <ElevationProfile route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                    <StationTable route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                </>
            ) : (
                <p>Loading the line and its elevation...</p>
            )}
        </main>
    )
}
