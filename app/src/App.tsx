import { useEffect, useState } from 'react'
import { ElevationProfile } from './ElevationProfile'
import { overviewHref, useStationSlug } from './pages'
import { loadRoute, type Route } from './route'
import { RouteMap } from './RouteMap'
import { StationPage } from './StationPage'
import { StationTable } from './StationTable'

// The map and, beside it, a station's panel.
const TOP_HEIGHT = 560

export function App() {
    const [error, setError] = useState<string>()
    const [route, setRoute] = useState<Route>()
    // The position along the line, in km from Bergen, that the map, the chart and the table all mark.
    const [hoverKm, setHoverKm] = useState<number | null>(null)
    const slug = useStationSlug()
    const station = route?.stations.find((candidate) => candidate.slug === slug)
    // With a station open, the map and the chart mark it unless the pointer is elsewhere.
    const marked = hoverKm ?? station?.km ?? null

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
                    <div style={{ display: 'flex', flexWrap: 'wrap', border: '1px solid #ddd' }}>
                        <div style={{ flex: '1 1 480px', height: TOP_HEIGHT }}>
                            <RouteMap route={route} hoverKm={marked} onHover={setHoverKm} station={station} />
                        </div>
                        {station && (
                            <aside
                                style={{
                                    flex: '0 1 440px',
                                    height: TOP_HEIGHT,
                                    overflowY: 'auto',
                                    boxSizing: 'border-box',
                                    padding: '12px 16px',
                                    borderLeft: '1px solid #ddd',
                                    background: '#fff',
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                    <h2 style={{ margin: 0 }}>{station.name}</h2>
                                    <a href={overviewHref} aria-label="Close" style={{ fontSize: 22, textDecoration: 'none', color: '#333' }}>
                                        ×
                                    </a>
                                </div>
                                <StationPage station={station} />
                            </aside>
                        )}
                    </div>
                    <ElevationProfile route={route} hoverKm={marked} onHover={setHoverKm} />
                    <StationTable route={route} hoverKm={hoverKm} onHover={setHoverKm} />
                </>
            ) : (
                <p>Loading the line and its elevation...</p>
            )}
        </main>
    )
}
