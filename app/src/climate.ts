import { aggregate } from './sample'

// The climate normal period, from seNorge's monthly means and totals.
const NORMAL: [string, string] = ['1991-01-01', '2020-12-31']

export type Month = { temperature: number; precipitation: number }
export type Climate = {
    year: number
    january: number
    july: number
    precipitation: number
    // January to December: the mean temperature and the mean total precipitation of each month.
    months: Month[]
}

/** Each point's 1991-2020 mean temperature (year, January, July) and yearly precipitation, and its months. */
export async function loadClimate(points: [number, number][]): Promise<(Climate | null)[]> {
    const [temperature, precipitation] = await Promise.all([
        aggregate('senorge_temperature_monthly', points, NORMAL),
        aggregate('senorge_precipitation_monthly', points, NORMAL),
    ])
    return points.map((_, index) => {
        const tg = monthly(temperature, index, 'tg')
        const rr = monthly(precipitation, index, 'rr')
        if (tg.length === 0 || rr.length === 0) return null
        const months = Array.from({ length: 12 }, (_, index) => ({
            temperature: mean(tg.filter(([month]) => month === index + 1).map(([, value]) => value)),
            precipitation: mean(rr.filter(([month]) => month === index + 1).map(([, value]) => value)),
        }))
        return {
            year: mean(tg.map(([, value]) => value)),
            january: months[0]?.temperature ?? NaN,
            july: months[6]?.temperature ?? NaN,
            precipitation: months.reduce((sum, month) => sum + month.precipitation, 0),
            months,
        }
    })
}

/** The point's monthly values, as [month, value]. */
function monthly(rows: Awaited<ReturnType<typeof aggregate>>, index: number, variable: string): [number, number][] {
    return rows
        .filter((row) => row.index === index && typeof row.properties[variable] === 'number')
        .map((row) => [Number(String(row.properties.t).slice(5, 7)), row.properties[variable] as number])
}

const mean = (numbers: number[]) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length
