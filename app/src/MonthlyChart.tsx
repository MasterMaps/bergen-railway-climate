import { useState } from 'react'

const WIDTH = 480
const HEIGHT = 220
const MARGIN = { top: 24, right: 12, bottom: 24, left: 52 }
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

type Props = {
    title: string
    values: number[]
    format: (value: number) => string
    // The bar's colour, from its value (to set warm and cold apart around zero).
    colour: (value: number) => string
    // The axis step, in the values' unit.
    step: number
}

/** One bar per month from a zero baseline, the hovered month's value named above it. */
export function MonthlyChart({ title, values, format, colour, step }: Props) {
    const [hovered, setHovered] = useState<number | null>(null)
    const low = Math.min(0, Math.floor(Math.min(...values) / step) * step)
    const high = Math.max(0, Math.ceil(Math.max(...values) / step) * step)
    const plot = { width: WIDTH - MARGIN.left - MARGIN.right, height: HEIGHT - MARGIN.top - MARGIN.bottom }
    const band = plot.width / 12
    const x = (month: number) => MARGIN.left + month * band
    const y = (value: number) => MARGIN.top + ((high - value) / (high - low || 1)) * plot.height
    const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step)
    const shown = hovered === null ? undefined : values[hovered]

    return (
        <figure style={{ margin: 0, flex: '1 1 380px', maxWidth: WIDTH }}>
            <figcaption style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{title}</figcaption>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={title}>
                {ticks.map((tick) => (
                    <g key={tick}>
                        <line
                            x1={MARGIN.left}
                            x2={WIDTH - MARGIN.right}
                            y1={y(tick)}
                            y2={y(tick)}
                            stroke={tick === 0 ? '#999' : '#eee'}
                        />
                        <text x={MARGIN.left - 6} y={y(tick) + 4} fontSize={11} textAnchor="end" fill="#555">
                            {format(tick)}
                        </text>
                    </g>
                ))}
                {values.map((value, month) => {
                    const top = Math.min(y(value), y(0))
                    return (
                        <g key={month} onMouseEnter={() => setHovered(month)} onMouseLeave={() => setHovered(null)}>
                            {/* The whole column is the target, not only the bar. */}
                            <rect x={x(month)} y={MARGIN.top} width={band} height={plot.height} fill="transparent" />
                            <rect
                                x={x(month) + band * 0.18}
                                y={top}
                                width={band * 0.64}
                                height={Math.max(1, Math.abs(y(value) - y(0)))}
                                rx={2}
                                fill={colour(value)}
                                opacity={hovered === null || hovered === month ? 1 : 0.55}
                            />
                            <text x={x(month) + band / 2} y={HEIGHT - 8} fontSize={11} textAnchor="middle" fill="#555">
                                {MONTHS[month]}
                            </text>
                        </g>
                    )
                })}
                {hovered !== null && shown !== undefined && (
                    <text
                        x={Math.min(Math.max(x(hovered) + band / 2, MARGIN.left + 50), WIDTH - MARGIN.right - 50)}
                        y={14}
                        fontSize={12}
                        textAnchor="middle"
                        fill="#000"
                        pointerEvents="none"
                    >
                        {`${MONTH_NAMES[hovered]}: ${format(shown)}`}
                    </text>
                )}
            </svg>
        </figure>
    )
}

export { MONTH_NAMES }
