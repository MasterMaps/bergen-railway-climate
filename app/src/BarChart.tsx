import { useState } from 'react'

const WIDTH = 480
const HEIGHT = 220
const MARGIN = { top: 24, right: 12, bottom: 24, left: 56 }

type Props = {
    title: string
    values: number[]
    // Each bar's axis label ('' for none) and its name when hovered.
    labels: string[]
    names: string[]
    format: (value: number) => string
    // The bar's colour, from its value (to set two sides of zero apart).
    colour: (value: number) => string
    // The axis step, in the values' unit; a round step for about four intervals when left out.
    step?: number
    // A straight line from the first bar to the last, such as a linear trend.
    line?: [number, number]
}

/** One bar per value from a zero baseline, the hovered bar's value named above the chart. */
export function BarChart({ title, values, labels, names, format, colour, step, line }: Props) {
    const [hovered, setHovered] = useState<number | null>(null)
    const all = line ? [...values, ...line] : values
    step ??= roundStep(Math.max(...all, 0) - Math.min(...all, 0))
    const low = Math.min(0, Math.floor(Math.min(...all) / step) * step)
    const high = Math.max(0, Math.ceil(Math.max(...all) / step) * step)
    const plot = { width: WIDTH - MARGIN.left - MARGIN.right, height: HEIGHT - MARGIN.top - MARGIN.bottom }
    const band = plot.width / values.length
    const x = (index: number) => MARGIN.left + index * band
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
                {values.map((value, index) => (
                    <g key={index} onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)}>
                        {/* The whole column is the target, not only the bar. */}
                        <rect x={x(index)} y={MARGIN.top} width={band} height={plot.height} fill="transparent" />
                        <rect
                            x={x(index) + band * 0.18}
                            y={Math.min(y(value), y(0))}
                            width={band * 0.64}
                            height={Math.max(1, Math.abs(y(value) - y(0)))}
                            rx={Math.min(2, band * 0.2)}
                            fill={colour(value)}
                            opacity={hovered === null || hovered === index ? 1 : 0.55}
                        />
                        {labels[index] && (
                            <text x={x(index) + band / 2} y={HEIGHT - 8} fontSize={11} textAnchor="middle" fill="#555">
                                {labels[index]}
                            </text>
                        )}
                    </g>
                ))}
                {line && (
                    <line
                        x1={x(0) + band / 2}
                        x2={x(values.length - 1) + band / 2}
                        y1={y(line[0])}
                        y2={y(line[1])}
                        stroke="#222"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        pointerEvents="none"
                    />
                )}
                {hovered !== null && shown !== undefined && (
                    <text
                        x={Math.min(Math.max(x(hovered) + band / 2, MARGIN.left + 60), WIDTH - MARGIN.right - 60)}
                        y={14}
                        fontSize={12}
                        textAnchor="middle"
                        fill="#000"
                        pointerEvents="none"
                    >
                        {`${names[hovered]}: ${format(shown)}`}
                    </text>
                )}
            </svg>
        </figure>
    )
}

/** 1, 2 or 5 times a power of ten, near a quarter of *span*. */
function roundStep(span: number): number {
    const rough = (span || 1) / 4
    const power = 10 ** Math.floor(Math.log10(rough))
    return ([1, 2, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power
}
