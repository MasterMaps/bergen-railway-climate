import type { Month } from './climate'
import { aggregate } from './sample'

// The thresholds the stored day counts use (plugins/rasters/senorge_yearly.yaml).
export const FREEZING = 0
export const GROWING = 5
export const HEAVY = 30
export const RECENT_DAYS = 30
// Days asked for: enough to hold the last RECENT_DAYS days the daily store has.
const LOOKBACK_DAYS = 45

export type RecentDay = { date: string; temperature: number; normal: number }
export type Recent = { days: RecentDay[]; precipitation: number; normalPrecipitation: number }

/**
 * A point's last days of seNorge's daily mean temperature and precipitation, through one small
 * request each, against the 1991-2020 normal for those days, which *months* give: the monthly
 * normal, read as the value at the middle of its month, with the days in between interpolated.
 */
export async function loadRecent(point: [number, number], months: Month[]): Promise<Recent | null> {
    const end = new Date()
    const start = new Date(end.getTime() - LOOKBACK_DAYS * 86_400_000)
    const period: [string, string] = [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)]
    const [temperature, precipitation] = await Promise.all([
        aggregate('senorge_temperature_daily', [point], period),
        aggregate('senorge_precipitation_daily', [point], period),
    ])
    const totals = new Map(
        precipitation
            .filter((row) => typeof row.properties.rr === 'number')
            .map((row) => [String(row.properties.t).slice(0, 10), row.properties.rr as number])
    )
    const days = temperature
        .filter((row) => typeof row.properties.tg === 'number')
        .map((row) => {
            const date = String(row.properties.t).slice(0, 10)
            return { date, temperature: row.properties.tg as number, precipitation: totals.get(date) ?? NaN }
        })
        .filter((day) => !Number.isNaN(day.precipitation))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-RECENT_DAYS)
    if (days.length === 0) return null
    return {
        days: days.map((day) => ({
            date: day.date,
            temperature: day.temperature,
            normal: onDay(day.date, months.map((month) => month.temperature)),
        })),
        precipitation: days.reduce((sum, day) => sum + day.precipitation, 0),
        normalPrecipitation: days.reduce(
            (sum, day) =>
                sum + onDay(day.date, months.map((month, index) => month.precipitation / daysIn(day.date, index))),
            0
        ),
    }
}

/** The value on *date* of a quantity given for the middle of each month, interpolated between them. */
function onDay(date: string, monthly: number[]): number {
    const month = Number(date.slice(5, 7)) - 1
    const position = (Number(date.slice(8, 10)) - 0.5) / daysIn(date, month) - 0.5
    const other = (month + (position < 0 ? 11 : 1)) % 12
    const share = Math.abs(position)
    return (monthly[month] ?? NaN) * (1 - share) + (monthly[other] ?? NaN) * share
}

const daysIn = (date: string, month: number) => new Date(Date.UTC(Number(date.slice(0, 4)), month + 1, 0)).getUTCDate()
