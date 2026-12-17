import type { MouseEvent } from 'react'
import { stationHref } from './pages'
import { pointAt, type Route } from './route'

const WIDTH = 1400
const HEIGHT = 280
const MARGIN = { top: 70, right: 50, bottom: 30, left: 50 }
// Shades of the terrain fill, drawn inside it, so a tunnel or bridge reads as part of the track.
const BAND = { tunnel: '#8a6d46', bridge: '#3f7fbf' }

type Props = { route: Route; hoverKm: number | null; onHover: (km: number | null) => void }

/** The track's elevation from Bergen to Oslo, with its stations, tunnels and bridges, marking the hovered position. */
export function ElevationProfile({ route, hoverKm, onHover }: Props) {
    const known = route.points.filter((point) => point.elevation !== null)
    const length = route.points.at(-1)?.km ?? 1
    // Room above the highest point, below the station names.
    const top = Math.ceil((Math.max(...known.map((point) => point.elevation ?? 0)) * 1.15) / 250) * 250
    const plot = WIDTH - MARGIN.left - MARGIN.right
    const x = (km: number) => MARGIN.left + (km / length) * plot
    const y = (metres: number) => HEIGHT - MARGIN.bottom - (metres / top) * (HEIGHT - MARGIN.top - MARGIN.bottom)
    const track = known.map((point) => `${x(point.km).toFixed(1)},${y(point.elevation ?? 0).toFixed(1)}`)
    const area = `M${x(known[0]?.km ?? 0)},${y(0)} L${track.join(' L')} L${x(known.at(-1)?.km ?? 0)},${y(0)} Z`
    const levels = Array.from({ length: top / 250 + 1 }, (_, index) => index * 250)
    const distances = Array.from({ length: Math.floor(length / 50) + 1 }, (_, index) => index * 50)
    const hovered = hoverKm === null ? undefined : pointAt(route, hoverKm)

    const move = (event: MouseEvent<SVGSVGElement>) => {
        const box = event.currentTarget.getBoundingClientRect()
        const km = (((event.clientX - box.left) / box.width) * WIDTH - MARGIN.left) / plot * length
        onHover(km >= 0 && km <= length ? km : null)
    }

    return (
        <figure style={{ margin: 0 }}>
            <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                style={{ width: '100%', height: 'auto' }}
                role="img"
                onMouseMove={move}
                onMouseLeave={() => onHover(null)}
            >
                <title>Elevation of the Bergen Line, from Bergen to Oslo</title>
                <defs>
                    <clipPath id="terrain">
                        <path d={area} />
                    </clipPath>
                </defs>
                {levels.map((level) => (
                    <g key={level}>
                        <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(level)} y2={y(level)} stroke="#e5e5e5" />
                        <text x={MARGIN.left - 6} y={y(level) + 4} fontSize={11} textAnchor="end" fill="#555">
                            {level} m
                        </text>
                    </g>
                ))}
                {distances.map((km) => (
                    <text key={km} x={x(km)} y={HEIGHT - 10} fontSize={11} textAnchor="middle" fill="#555">
                        {km} km
                    </text>
                ))}
                <path d={area} fill="#d9c9b0" />
                <g clipPath="url(#terrain)">
                    {route.structures.map((structure) => (
                        <rect
                            key={`${structure.kind}-${structure.from}`}
                            x={x(structure.from)}
                            width={Math.max(0.5, x(structure.to) - x(structure.from))}
                            y={MARGIN.top}
                            height={HEIGHT - MARGIN.top - MARGIN.bottom}
                            fill={BAND[structure.kind]}
                            fillOpacity={0.18}
                        />
                    ))}
                </g>
                <path d={area} fill="none" stroke="#8a6d46" strokeWidth={1} />
                {route.stations.map((station) => (
                    <a key={station.name} href={stationHref(station)}>
                        <line
                            x1={x(station.km)}
                            x2={x(station.km)}
                            y1={y(station.elevation ?? 0)}
                            y2={MARGIN.top - 4}
                            stroke="#333"
                            strokeDasharray="2 2"
                        />
                        <circle cx={x(station.km)} cy={y(station.elevation ?? 0)} r={3} fill="#333" />
                        {/* A target larger than the dot. */}
                        <circle cx={x(station.km)} cy={y(station.elevation ?? 0)} r={9} fill="transparent">
                            <title>{`${station.name}, ${Math.round(station.elevation ?? 0)} m`}</title>
                        </circle>
                        <text
                            transform={`translate(${x(station.km) + 3},${MARGIN.top - 8}) rotate(-45)`}
                            fontSize={11}
                            fill="#333"
                        >
                            {station.name}
                        </text>
                    </a>
                ))}
                {hovered && (
                    <g pointerEvents="none">
                        <line
                            x1={x(hovered.km)}
                            x2={x(hovered.km)}
                            y1={MARGIN.top}
                            y2={HEIGHT - MARGIN.bottom}
                            stroke="#000"
                        />
                        <circle cx={x(hovered.km)} cy={y(hovered.elevation ?? 0)} r={5} fill="#000" stroke="#fff" />
                        <text
                            x={x(hovered.km) + (hovered.km > length * 0.8 ? -8 : 8)}
                            y={MARGIN.top + 14}
                            fontSize={12}
                            textAnchor={hovered.km > length * 0.8 ? 'end' : 'start'}
                            fill="#000"
                        >
                            {`${hovered.km.toFixed(1)} km, ${Math.round(hovered.elevation ?? 0)} m`}
                            {hovered.structure ? `, ${hovered.structure.name ?? hovered.structure.kind}` : ''}
                        </text>
                    </g>
                )}
            </svg>
            <figcaption style={{ fontSize: 13, color: '#555' }}>
                Track elevation from Bergen to Oslo. The ground is read every 500 m from Kartverket's terrain model (DTM, 25 m) and averaged over 1 km each way;
                through tunnels (darker) and over bridges (blue) the track runs straight between their ends, from
                OpenStreetMap.
            </figcaption>
        </figure>
    )
}
