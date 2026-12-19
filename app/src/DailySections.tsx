import { BarChart } from './BarChart'
import { trend } from './climate'
import { FREEZING, GROWING, HEAVY, RECENT_DAYS, type Recent } from './daily'
import type { StationClimate, YearIndices } from './stationClimate'

const WARM = '#c8553d'
const COLD = '#3b75af'
const WET = '#1f9e89'

const dayMonth = (date: string) => `${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.`
const longDate = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const more = (value: number, up: string, down: string) => (value < 0 ? down : up)

/** The last days' mean temperature against the 1991-2020 normal for those days, and their precipitation. */
export function RecentWeather({ recent }: { recent: Recent }) {
    const { days, precipitation, normalPrecipitation } = recent
    const first = days[0]
    const last = days.at(-1)
    if (!first || !last) return null
    const difference = days.reduce((sum, day) => sum + day.temperature - day.normal, 0) / days.length
    const share = (precipitation / normalPrecipitation) * 100
    return (
        <section>
            <h2>The last {RECENT_DAYS} days</h2>
            <p style={{ fontSize: 14, maxWidth: 760 }}>
                From {longDate(first.date)} to {longDate(last.date)} it was {Math.abs(difference).toFixed(1)} °C{' '}
                {more(difference, 'warmer', 'colder')} than normal for these days, with {Math.round(precipitation)} mm of
                precipitation: {Math.round(share)} % of the normal {Math.round(normalPrecipitation)} mm.
            </p>
            <BarChart
                title="Daily mean temperature, difference from the 1991-2020 normal for the day"
                values={days.map((day) => day.temperature - day.normal)}
                labels={days.map((day, index) => (index % 7 === 0 ? dayMonth(day.date) : ''))}
                names={days.map((day) => `${longDate(day.date)} (${day.temperature.toFixed(1)} °C)`)}
                format={(value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)} °C`}
                colour={(value) => (value < 0 ? COLD : WARM)}
            />
            <p style={{ fontSize: 13, color: '#555', maxWidth: 760 }}>
                The normal for a day is interpolated between the 1991-2020 normals of the months around it.
            </p>
        </section>
    )
}

/** Yearly counts of freezing, growing-season and heavy-precipitation days, each with its trend. */
export function DayCounts({ years }: { years: YearIndices[] }) {
    if (years.length < 2) return null
    const labels = years.map((year) => (year.year % 5 === 0 ? String(year.year) : ''))
    const names = years.map((year) => String(year.year))
    const counts = (key: keyof Omit<YearIndices, 'year'>) => {
        const values = years.map((year) => year[key])
        return { values, trend: trend(years.map((year, index) => [year.year, values[index] ?? 0])) }
    }
    const freezing = counts('freezing')
    const growing = counts('growing')
    const heavy = counts('heavy')
    const perDecade = (slope: number) =>
        `${Math.abs(slope * 10).toFixed(1)} ${more(slope, 'more', 'fewer')} a decade`
    const days = (value: number) => `${Math.round(value)} days`
    return (
        <section>
            <h3>Days that matter for the railway</h3>
            <p style={{ fontSize: 14, maxWidth: 760 }}>
                Per year from {years[0]?.year} to {years.at(-1)?.year}: freezing days {perDecade(freezing.trend.slope)}, growing-season
                days {perDecade(growing.trend.slope)}, and heavy-precipitation days {perDecade(heavy.trend.slope)}.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
                <BarChart
                    title={`Freezing days (daily mean below ${FREEZING} °C)`}
                    values={freezing.values}
                    labels={labels}
                    names={names}
                    format={days}
                    colour={() => COLD}
                    line={freezing.trend.ends}
                />
                <BarChart
                    title={`Growing-season days (daily mean ${GROWING} °C or more)`}
                    values={growing.values}
                    labels={labels}
                    names={names}
                    format={days}
                    colour={() => WARM}
                    line={growing.trend.ends}
                />
                <BarChart
                    title={`Heavy-precipitation days (${HEAVY} mm or more)`}
                    values={heavy.values}
                    labels={labels}
                    names={names}
                    format={days}
                    colour={() => WET}
                    line={heavy.trend.ends}
                />
            </div>
            <p style={{ fontSize: 13, color: '#555', maxWidth: 760 }}>
                Counted on the daily mean temperature and the day’s precipitation. Heavy precipitation can wash out the
                track and set off landslides; a freezing day counts the days, not the frost and thaw within them, for
                which the day’s lowest and highest temperatures are needed.
            </p>
        </section>
    )
}

/** The warmest, coldest and wettest days since the first year stored, with their year. */
export function Records({ records, first }: { records: StationClimate['records']; first: number }) {
    const { warmest, coldest, wettest } = records
    const rows: [string, string, number][] = [
        ['Warmest day', `${warmest.value.toFixed(1)} °C`, warmest.year],
        ['Coldest day', `${coldest.value.toFixed(1)} °C`, coldest.year],
        ['Wettest day', `${Math.round(wettest.value)} mm`, wettest.year],
    ]
    return (
        <section>
            <h2>Records since {first}</h2>
            <table style={{ borderCollapse: 'collapse', fontSize: 14 }}>
                <tbody>
                    {rows.map(([label, value, year]) => (
                        <tr key={label}>
                            <td style={{ padding: '2px 16px 2px 0', color: '#555' }}>{label}</td>
                            <td style={{ padding: '2px 16px', textAlign: 'right' }}>{value}</td>
                            <td style={{ padding: '2px 0' }}>in {year}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p style={{ fontSize: 13, color: '#555' }}>Daily means and totals, so a single hour could have been warmer, colder or wetter.</p>
        </section>
    )
}
