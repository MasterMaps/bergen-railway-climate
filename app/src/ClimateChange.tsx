import { BarChart } from './BarChart'
import { mean, RECENT_YEARS, trend, type Climate } from './climate'

const WARM = '#c8553d'
const COLD = '#3b75af'
const WET = '#1f9e89'
const DRY = '#a6611a'

const change = (value: number, up: string, down: string) => (value < 0 ? down : up)
const signed = (value: number, digits: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)}`

/**
 * How each year since 1991 differs from the 1991-2020 normal, with the linear trend, and how the
 * recent years compare with the normal.
 */
export function ClimateChange({ climate }: { climate: Climate }) {
    const years = climate.years
    if (years.length < 2) return null
    const warmer = years.map((year) => year.temperature - climate.year)
    const wetter = years.map((year) => (year.precipitation / climate.precipitation - 1) * 100)
    const warming = trend(years.map((year, index) => [year.year, warmer[index] ?? 0]))
    const wetting = trend(years.map((year, index) => [year.year, wetter[index] ?? 0]))
    const recent = years.slice(-RECENT_YEARS)
    const recentWarmer = mean(recent.map((year) => year.temperature)) - climate.year
    const recentWetter = (mean(recent.map((year) => year.precipitation)) / climate.precipitation - 1) * 100
    const first = years[0]?.year ?? 1991
    const last = years.at(-1)?.year ?? first
    const labels = years.map((year) => (year.year % 5 === 0 ? String(year.year) : ''))
    const names = years.map((year) => String(year.year))

    return (
        <section>
            <h2>Climate change since {first}</h2>
            <p style={{ fontSize: 14, maxWidth: 760 }}>
                From {first} to {last} the mean temperature has {change(warming.slope * 10, 'risen', 'fallen')} by{' '}
                {Math.abs(warming.slope * 10).toFixed(2)} °C a decade, and precipitation has{' '}
                {change(wetting.slope * 10, 'risen', 'fallen')} by {Math.abs(wetting.slope * 10).toFixed(1)} % of the normal a
                decade. The last {RECENT_YEARS} years ({recent[0]?.year}-{last}) were{' '}
                {Math.abs(recentWarmer).toFixed(1)} °C {change(recentWarmer, 'warmer', 'colder')} and{' '}
                {Math.abs(recentWetter).toFixed(0)} % {change(recentWetter, 'wetter', 'drier')} than the 1991-2020 normal.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
                <BarChart
                    title="Mean temperature, difference from the 1991-2020 normal"
                    values={warmer}
                    labels={labels}
                    names={names}
                    format={(value) => `${signed(value, 1)} °C`}
                    colour={(value) => (value < 0 ? COLD : WARM)}
                    step={1}
                    line={warming.ends}
                />
                <BarChart
                    title="Precipitation, difference from the 1991-2020 normal"
                    values={wetter}
                    labels={labels}
                    names={names}
                    format={(value) => `${signed(value, 0)} %`}
                    colour={(value) => (value < 0 ? DRY : WET)}
                    step={10}
                    line={wetting.ends}
                />
            </div>
            <p style={{ fontSize: 13, color: '#555', maxWidth: 760 }}>
                Each bar is one year; the dashed line is the linear trend from {first} to {last}. Precipitation varies
                much from one year to the next, so its trend over these years is less certain than the temperature's.
            </p>
        </section>
    )
}
