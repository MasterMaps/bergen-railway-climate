import { parquetReadObjects } from 'hyparquet'
import { compressors } from 'hyparquet-compressors'
import { baseUrl } from './api/client'
import { normal, type Climate, type MonthValue } from './climate'

// The station profile (plugins/profiles/station_climate.yaml): the values GeoService stores per
// station, read for one station or for all of them in one request.
const PROFILE = 'station_climate'
const COLLECTION = 'bergen_line_stations'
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

    const temperature = yearly('temperature_yearly')
    const precipitation = yearly('precipitation_yearly')
    const years = [...temperature.keys()]
        .filter((year) => precipitation.has(year))
        .map((year) => ({ year, temperature: temperature.get(year) ?? NaN, precipitation: precipitation.get(year) ?? NaN }))
    const climate = normal(series('temperature_monthly'), series('precipitation_monthly'), years)
    if (!climate) return null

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

/**
 * Every station's 1991-2020 normal, by its OpenStreetMap id, from the profile of all stations in
 * one GeoParquet file: one row per card, station and period.
 */
export async function loadNormals(): Promise<Map<string, Climate>> {
    const response = await fetch(`${baseUrl}/profiles/${PROFILE}/${COLLECTION}/data.parquet`, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`Station profiles: ${response.status}`)
    const rows = (await parquetReadObjects({
        file: await response.arrayBuffer(),
        columns: ['card', 'feature_id', 'period_start', 'value'],
        compressors,
    })) as { card: string; feature_id: string; period_start: Date | string; value: number | null }[]
    const monthly = new Map<string, { temperature: MonthValue[]; precipitation: MonthValue[] }>()
    for (const row of rows) {
        const variable =
            row.card === 'temperature_monthly' ? 'temperature' : row.card === 'precipitation_monthly' ? 'precipitation' : null
        if (!variable || typeof row.value !== 'number') continue
        const start = row.period_start instanceof Date ? row.period_start.toISOString() : String(row.period_start)
        const station = monthly.get(row.feature_id) ?? { temperature: [], precipitation: [] }
        station[variable].push({ year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)), value: row.value })
        monthly.set(row.feature_id, station)
    }
    const normals = new Map<string, Climate>()
    for (const [station, { temperature, precipitation }] of monthly) {
        const climate = normal(temperature, precipitation)
        if (climate) normals.set(station, climate)
    }
    return normals
}
