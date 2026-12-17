import { LAST_YEAR, mean } from './climate'
import { aggregate } from './sample'

// The thresholds the indices count days against, on the daily mean temperature and the day's total.
export const FREEZING = 0
export const GROWING = 5
export const HEAVY = 30
const NORMAL = { first: 1991, last: 2020 }
export const RECENT_DAYS = 30

type Day = { date: string; temperature: number; precipitation: number }
export type YearIndices = { year: number; freezing: number; growing: number; heavy: number }
export type Record = { value: number; date: string }
export type RecentDay = { date: string; temperature: number; normal: number }
export type Daily = {
    years: YearIndices[]
    records: { warmest: Record; coldest: Record; wettest: Record }
    recent: { days: RecentDay[]; precipitation: number; normalPrecipitation: number }
}

/**
 * A point's days since 1991 from seNorge's daily mean temperature and precipitation, through one
 * request each, as yearly counts of freezing, growing-season and heavy-precipitation days, the
 * records, and the last days against the 1991-2020 normal for the same days of the year.
 */
export async function loadDaily(point: [number, number]): Promise<Daily | null> {
    const period: [string, string] = [`${NORMAL.first}-01-01`, `${LAST_YEAR + 1}-12-31`]
    const [temperature, precipitation] = await Promise.all([
        aggregate('senorge_temperature_daily', [point], period),
        aggregate('senorge_precipitation_daily', [point], period),
    ])
    const totals = new Map(
        precipitation
            .filter((row) => typeof row.properties.rr === 'number')
            .map((row) => [String(row.properties.t).slice(0, 10), row.properties.rr as number])
    )
    const days: Day[] = temperature
        .filter((row) => typeof row.properties.tg === 'number')
        .map((row) => {
            const date = String(row.properties.t).slice(0, 10)
            return { date, temperature: row.properties.tg as number, precipitation: totals.get(date) ?? NaN }
        })
        .filter((day) => !Number.isNaN(day.precipitation))
        .sort((a, b) => a.date.localeCompare(b.date))
    if (days.length === 0) return null
    return { years: indices(days), records: records(days), recent: recent(days) }
}

function indices(days: Day[]): YearIndices[] {
    const years: YearIndices[] = []
    for (let year = NORMAL.first; year <= LAST_YEAR; year++) {
        const own = days.filter((day) => day.date.startsWith(`${year}-`))
        if (own.length < 365) continue
        years.push({
            year,
            freezing: own.filter((day) => day.temperature < FREEZING).length,
            growing: own.filter((day) => day.temperature >= GROWING).length,
            heavy: own.filter((day) => day.precipitation >= HEAVY).length,
        })
    }
    return years
}

function records(days: Day[]): Daily['records'] {
    const extreme = (value: (day: Day) => number, better: (a: number, b: number) => boolean) =>
        days.reduce((best, day) => (better(value(day), best.value) ? { value: value(day), date: day.date } : best), {
            value: value(days[0] as Day),
            date: (days[0] as Day).date,
        })
    return {
        warmest: extreme((day) => day.temperature, (a, b) => a > b),
        coldest: extreme((day) => day.temperature, (a, b) => a < b),
        wettest: extreme((day) => day.precipitation, (a, b) => a > b),
    }
}

/** The last days, each with the 1991-2020 mean of the same day of the year. */
function recent(days: Day[]): Daily['recent'] {
    const normals = new Map<string, { temperature: number[]; precipitation: number[] }>()
    for (const day of days) {
        const year = Number(day.date.slice(0, 4))
        if (year < NORMAL.first || year > NORMAL.last) continue
        const key = day.date.slice(5)
        const entry = normals.get(key) ?? { temperature: [], precipitation: [] }
        entry.temperature.push(day.temperature)
        entry.precipitation.push(day.precipitation)
        normals.set(key, entry)
    }
    const last = days.slice(-RECENT_DAYS)
    const normal = (day: Day) => normals.get(day.date.slice(5))
    return {
        days: last.map((day) => ({
            date: day.date,
            temperature: day.temperature,
            normal: mean(normal(day)?.temperature ?? [NaN]),
        })),
        precipitation: last.reduce((sum, day) => sum + day.precipitation, 0),
        normalPrecipitation: last.reduce((sum, day) => sum + mean(normal(day)?.precipitation ?? [NaN]), 0),
    }
}
