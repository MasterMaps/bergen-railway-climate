import { openStation, overviewHref, stationHref } from './pages'
import type { Route, Station } from './route'

const BAR = {
    display: 'flex',
    flexWrap: 'wrap' as const,
    alignItems: 'center',
    gap: 16,
    padding: '8px 0',
    borderBottom: '1px solid #ddd',
    fontSize: 14,
}

/** Back to the line, the stations either side along it, and any station by name. */
export function StationNav({ route, station }: { route: Route; station: Station }) {
    const index = route.stations.indexOf(station)
    const previous = route.stations[index - 1]
    const next = route.stations[index + 1]
    return (
        <nav style={BAR}>
            <a href={overviewHref}>Bergen Line</a>
            <span style={{ color: '#999' }}>/</span>
            <select
                value={station.slug}
                onChange={(event) => {
                    const chosen = route.stations.find((candidate) => candidate.slug === event.target.value)
                    if (chosen) openStation(chosen)
                }}
                aria-label="Station"
            >
                {route.stations.map((candidate) => (
                    <option key={candidate.slug} value={candidate.slug}>
                        {candidate.name}
                    </option>
                ))}
            </select>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 16 }}>
                {previous ? <a href={stationHref(previous)}>← {previous.name}</a> : <span />}
                {next && <a href={stationHref(next)}>{next.name} →</a>}
            </span>
        </nav>
    )
}
