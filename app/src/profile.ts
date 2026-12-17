import { baseUrl } from './api/client'
import { mean, type Climate, type Month } from './climate'

// The station profile (plugins/profiles/station_climate.yaml): the values GeoService stores per
// station, read in one request.
const PROFILE = 'station_climate'
const COLLECTION = 'bergen_line_stations'
const NORMAL = { first: 1991, last: 2020 }
// The first year shown; the stored tables start in 1990, the year before the normal.
export const FIRST_YEAR = 1991

type Point = { period: string; value: number | null }
type Card = { id: string; series: Point[] }
type Profile = { sections: { cards: Card[] }[] }

export type YearIndices = { year: number; freezing: number; growing: number; heavy: number }
export type Extreme = { value: number; year: number }
export type StationClimate = {
    climate: Climate
    days: YearIndices[]
    records: { warmest: Extreme; coldest: Extreme; wettest: Extreme }
}

/** A station's stored climate: its 1991-2020 normal, its years, its day counts and its records. */
export async function loadStationClimate(osm: string): Promise<StationClimate | null> {
    const response = await fetch(`${baseUrl}/profiles/${PROFILE}/${COLLECTION}/features/${osm}`)
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Station profile: ${response.status}`)
    const profile = (await response.json()) as Profile
    const cards = new Map(profile.sections.flatMap((section) => section.cards).map((card) => [card.id, card]))
    const series = (id: string) =>
        (cards.get(id)?.series ?? [])
            .filter((point): point is { period: string; value: number } => typeof point.value === 'number')
            .map((point) => ({ year: Number(point.period.slice(0, 4)), month: Number(point.period.slice(5, 7)), value: point.value }))
    const yearly = (id: string) => new Map(series(id).filter((row) => row.year >= FIRST_YEAR).map((row) => [row.year, row.value]))

    const inNormal = (rows: ReturnType<typeof series>) => rows.filter((row) => row.year >= NORMAL.first && row.year <= NORMAL.last)
    const tg = inNormal(series('temperature_monthly'))
    const rr = inNormal(series('precipitation_monthly'))
    if (tg.length === 0 || rr.length === 0) return null
    const months: Month[] = Array.from({ length: 12 }, (_, month) => ({
        temperature: mean(tg.filter((row) => row.month === month + 1).map((row) => row.value)),
        precipitation: mean(rr.filter((row) => row.month === month + 1).map((row) => row.value)),
    }))

    const temperature = yearly('temperature_yearly')
    const precipitation = yearly('precipitation_yearly')
    const years = [...temperature.keys()]
        .filter((year) => precipitation.has(year))
        .map((year) => ({ year, temperature: temperature.get(year) ?? NaN, precipitation: precipitation.get(year) ?? NaN }))
    const climate: Climate = {
        year: mean(tg.map((row) => row.value)),
        january: months[0]?.temperature ?? NaN,
        july: months[6]?.temperature ?? NaN,
        precipitation: months.reduce((sum, month) => sum + month.precipitation, 0),
        months,
        years,
    }

    const freezing = yearly('freezing_days')
    const growing = yearly('growing_days')
    const heavy = yearly('heavy_precipitation_days')
    const days = [...freezing.keys()]
        .filter((year) => growing.has(year) && heavy.has(year))
        .map((year) => ({ year, freezing: freezing.get(year) ?? 0, growing: growing.get(year) ?? 0, heavy: heavy.get(year) ?? 0 }))

    const extreme = (id: string, higher: boolean): Extreme =>
        [...yearly(id)].reduce<Extreme>(
            (best, [year, value]) => ((higher ? value > best.value : value < best.value) ? { value, year } : best),
            { value: higher ? -Infinity : Infinity, year: NaN }
        )
    return {
        climate,
        days,
        records: {
            warmest: extreme('warmest_day', true),
            coldest: extreme('coldest_day', false),
            wettest: extreme('wettest_day', true),
        },
    }
}
