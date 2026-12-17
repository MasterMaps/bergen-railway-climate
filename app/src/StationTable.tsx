import { useEffect, useState } from 'react'
import { loadClimate, type Climate } from './climate'
import { openStation, stationHref } from './pages'
import type { Route } from './route'

type Props = { route: Route; hoverKm: number | null; onHover: (km: number | null) => void }

const CELL = { padding: '3px 12px', borderBottom: '1px solid #eee' }
const NUMBER = { ...CELL, textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' }

const degrees = (value: number | undefined) => (value === undefined ? '' : `${value.toFixed(1)} °C`)

/**
 * The stations from Bergen to Oslo with their elevation and 1991-2020 climate; hovering a row
 * marks the station on the map and the chart.
 */
export function StationTable({ route, hoverKm, onHover }: Props) {
    const [climate, setClimate] = useState<(Climate | null)[]>([])
    const [error, setError] = useState<string>()
    useEffect(() => {
        loadClimate(route.stations.map((station) => station.coordinates))
            .then(setClimate)
            .catch((reason: unknown) => setError(String(reason)))
    }, [route])

    return (
        <figure style={{ margin: '8px 0 16px' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                    <tr style={{ textAlign: 'left' }}>
                        <th style={CELL}>Station</th>
                        <th style={NUMBER}>Elevation</th>
                        <th style={NUMBER}>Mean temperature</th>
                        <th style={NUMBER}>January</th>
                        <th style={NUMBER}>July</th>
                        <th style={NUMBER}>Precipitation a year</th>
                    </tr>
                </thead>
                <tbody onMouseLeave={() => onHover(null)}>
                    {route.stations.map((station, index) => {
                        const normal = climate[index] ?? undefined
                        return (
                            <tr
                                key={station.name}
                                onMouseEnter={() => onHover(station.km)}
                                onClick={() => openStation(station)}
                                style={{
                                    background: hoverKm === station.km ? '#f0f0f0' : undefined,
                                    cursor: 'pointer',
                                }}
                            >
                                <td style={CELL}>
                                    <a href={stationHref(station)}>{station.name}</a>
                                </td>
                                <td style={NUMBER}>
                                    {station.elevation === null ? '' : `${Math.round(station.elevation)} m`}
                                </td>
                                <td style={NUMBER}>{degrees(normal?.year)}</td>
                                <td style={NUMBER}>{degrees(normal?.january)}</td>
                                <td style={NUMBER}>{degrees(normal?.july)}</td>
                                <td style={NUMBER}>{normal ? `${Math.round(normal.precipitation)} mm` : ''}</td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
            <figcaption style={{ fontSize: 13, color: '#555' }}>
                {error ??
                    'Climate is the 1991-2020 mean from seNorge 2018 (MET Norway) for the 1 km cell around each station, whose mean height can differ from the station’s.'}
            </figcaption>
        </figure>
    )
}
