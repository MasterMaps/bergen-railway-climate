import { aggregate } from './sample'

// The climate normal, and the last full year of seNorge's monthly data.
const NORMAL = { first: 1991, last: 2020 }
export const LAST_YEAR = 2025
// The recent years compared with the normal.
export const RECENT_YEARS = 10

export type Month = { temperature: number; precipitation: number }
export type Year = { year: number; temperature: number; precipitation: number }
export type Climate = {
    year: number
    january: number
    july: number
    precipitation: number
    // January to December: the mean temperature and the mean total precipitation of each month.
    months: Month[]
    // Each full year from 1991, with its mean temperature and total precipitation; only when asked for.
    years: Year[]
}

/**
 * Each point's 1991-2020 mean temperature (year, January, July) and yearly precipitation, and its
 * months; with *years*, also each year from 1991 to the last full one.
 */
export async function loadClimate(points: [number, number][], years = false): Promise<(Climate | null)[]> {
    const period: [string, string] = [`${NORMAL.first}-01-01`, `${years ? LAST_YEAR : NORMAL.last}-12-31`]
    const [temperature, precipitation] = await Promise.all([
        aggregate('senorge_temperature_monthly', points, period),
        aggregate('senorge_precipitation_monthly', points, period),
    ])
    return points.map((_, index) => {
        const tg = monthly(temperature, index, 'tg')
        const rr = monthly(precipitation, index, 'rr')
        if (tg.length === 0 || rr.length === 0) return null
        const normal = (rows: Row[]) => rows.filter((row) => row.year <= NORMAL.last)
        const months = Array.from({ length: 12 }, (_, month) => ({
            temperature: mean(normal(tg).filter((row) => row.month === month + 1).map((row) => row.value)),
            precipitation: mean(normal(rr).filter((row) => row.month === month + 1).map((row) => row.value)),
        }))
        return {
            year: mean(normal(tg).map((row) => row.value)),
            january: months[0]?.temperature ?? NaN,
            july: months[6]?.temperature ?? NaN,
            precipitation: months.reduce((sum, month) => sum + month.precipitation, 0),
            months,
            years: years ? yearly(tg, rr) : [],
        }
    })
}

/** The years with all twelve months of both variables. */
function yearly(tg: Row[], rr: Row[]): Year[] {
    const years: Year[] = []
    for (let year = NORMAL.first; year <= LAST_YEAR; year++) {
        const temperatures = tg.filter((row) => row.year === year).map((row) => row.value)
        const totals = rr.filter((row) => row.year === year).map((row) => row.value)
        if (temperatures.length !== 12 || totals.length !== 12) continue
        years.push({ year, temperature: mean(temperatures), precipitation: totals.reduce((sum, value) => sum + value, 0) })
    }
    return years
}

/** The least-squares line through (x, y): its slope and its value at each end of x. */
export function trend(points: [number, number][]): { slope: number; ends: [number, number] } {
    const mx = mean(points.map(([x]) => x))
    const my = mean(points.map(([, y]) => y))
    const slope =
        points.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) /
        points.reduce((sum, [x]) => sum + (x - mx) ** 2, 0)
    const first = points[0]?.[0] ?? mx
    const last = points.at(-1)?.[0] ?? mx
    return { slope, ends: [my + slope * (first - mx), my + slope * (last - mx)] }
}

type Row = { year: number; month: number; value: number }

/** The point's monthly values. */
function monthly(rows: Awaited<ReturnType<typeof aggregate>>, index: number, variable: string): Row[] {
    return rows
        .filter((row) => row.index === index && typeof row.properties[variable] === 'number')
        .map((row) => {
            const time = String(row.properties.t)
            return { year: Number(time.slice(0, 4)), month: Number(time.slice(5, 7)), value: row.properties[variable] as number }
        })
}

export const mean = (numbers: number[]) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length
