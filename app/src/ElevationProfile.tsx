import type { Route } from './route'

const WIDTH = 1000
const HEIGHT = 260
const MARGIN = { top: 70, right: 50, bottom: 30, left: 50 }

/** Elevation along the line from Bergen to Oslo, as an SVG area chart with the stations marked. */
export function ElevationProfile({ route }: { route: Route }) {
    const known = route.samples.filter((sample) => sample.elevation !== null)
    const length = route.samples.at(-1)?.km ?? 1
    const top = Math.ceil(Math.max(...known.map((sample) => sample.elevation ?? 0)) / 250) * 250
    const x = (km: number) => MARGIN.left + (km / length) * (WIDTH - MARGIN.left - MARGIN.right)
    const y = (metres: number) => HEIGHT - MARGIN.bottom - (metres / top) * (HEIGHT - MARGIN.top - MARGIN.bottom)
    const ground = known.map((sample) => `${x(sample.km).toFixed(1)},${y(sample.elevation ?? 0).toFixed(1)}`)
    const area = `M${x(known[0]?.km ?? 0)},${y(0)} L${ground.join(' L')} L${x(known.at(-1)?.km ?? 0)},${y(0)} Z`
    const levels = Array.from({ length: top / 250 + 1 }, (_, index) => index * 250)
    const distances = Array.from({ length: Math.floor(length / 50) + 1 }, (_, index) => index * 50)

    return (
        <figure style={{ margin: 0 }}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ width: '100%', height: 'auto' }} role="img">
                <title>Elevation along the Bergen Line, from Bergen to Oslo</title>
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
                <path d={area} fill="#d9c9b0" stroke="#8a6d46" strokeWidth={1} />
                {route.stations.map((station) => (
                    <g key={station.name}>
                        <line
                            x1={x(station.km)}
                            x2={x(station.km)}
                            y1={y(station.elevation ?? 0)}
                            y2={MARGIN.top - 4}
                            stroke="#b5121b"
                            strokeDasharray="2 2"
                        />
                        <circle cx={x(station.km)} cy={y(station.elevation ?? 0)} r={3} fill="#b5121b" />
                        <text
                            transform={`translate(${x(station.km) + 3},${MARGIN.top - 8}) rotate(-45)`}
                            fontSize={11}
                            fill="#333"
                        >
                            {station.name}
                        </text>
                    </g>
                ))}
            </svg>
            <figcaption style={{ fontSize: 13, color: '#555' }}>
                Ground elevation every 500 m along the line, from Copernicus DEM GLO-30, a surface model. In a tunnel
                it is the ground above the track: the peak near Finse is the mountain over the Finse tunnel.
            </figcaption>
        </figure>
    )
}
