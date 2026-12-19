import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { baseUrl } from "./api/client";
import { normal, type Climate, type MonthValue } from "./climate";

// The station profile (plugins/profiles/station_climate.yaml): a table dataset of the values
// GeoService stores per station. Every station's rows come in one Parquet file, read once per
// visit, so moving between stations needs no request.
const PROFILE = "station_climate";
const COLLECTION = "bergen_line_stations";
// The first year shown; the stored tables start in 1990, the year before the normal.
export const FIRST_YEAR = 1991;

export type YearIndices = {
  year: number;
  freezing: number;
  growing: number;
  heavy: number;
};
export type Extreme = { value: number; year: number };
export type StationClimate = {
  climate: Climate;
  days: YearIndices[];
  records: { warmest: Extreme; coldest: Extreme; wettest: Extreme };
};

// Each station's indicators, by OpenStreetMap id and then table id, each a series of periods.
type Indicators = Map<string, MonthValue[]>;
let profiles: Promise<Map<string, Indicators>> | undefined;

/** Every station's profile, read on first use. */
function loadProfiles(): Promise<Map<string, Indicators>> {
  profiles ??= readProfiles().catch((reason: unknown) => {
    profiles = undefined; // let a later call try again
    throw reason;
  });
  return profiles;
}

async function readProfiles(): Promise<Map<string, Indicators>> {
  const response = await fetch(`${baseUrl}/tables/${PROFILE}/data.parquet`, {
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`Station profiles: ${response.status}`);
  const rows = (await parquetReadObjects({
    file: await response.arrayBuffer(),
    columns: ["collection_id", "indicator", "feature_id", "period", "value"],
    compressors,
  })) as {
    collection_id: string;
    indicator: string;
    feature_id: string;
    period: Date | string;
    value: number | null;
  }[];
  const stations = new Map<string, Indicators>();
  for (const row of rows) {
    if (row.collection_id !== COLLECTION || typeof row.value !== "number")
      continue;
    const start =
      row.period instanceof Date
        ? row.period.toISOString()
        : String(row.period);
    const indicators =
      stations.get(row.feature_id) ?? new Map<string, MonthValue[]>();
    const series = indicators.get(row.indicator) ?? [];
    series.push({
      year: Number(start.slice(0, 4)),
      month: Number(start.slice(5, 7)),
      value: row.value,
    });
    indicators.set(row.indicator, series);
    stations.set(row.feature_id, indicators);
  }
  // A table keeps a feature's rows together, but not in period order.
  for (const indicators of stations.values()) {
    for (const series of indicators.values())
      series.sort((a, b) => a.year - b.year || a.month - b.month);
  }
  return stations;
}

/** A station's stored climate: its 1991-2020 normal, its years, its day counts and its records. */
export async function loadStationClimate(
  osm: string,
): Promise<StationClimate | null> {
  const indicators = (await loadProfiles()).get(osm);
  if (!indicators) return null;
  const series = (id: string) => indicators.get(id) ?? [];
  const yearly = (id: string) =>
    new Map(
      series(id)
        .filter((row) => row.year >= FIRST_YEAR)
        .map((row) => [row.year, row.value]),
    );

  const temperature = yearly("senorge_temperature_yearly_stations");
  const precipitation = yearly("senorge_precipitation_yearly_stations");
  const years = [...temperature.keys()]
    .filter((year) => precipitation.has(year))
    .sort((a, b) => a - b)
    .map((year) => ({
      year,
      temperature: temperature.get(year) ?? NaN,
      precipitation: precipitation.get(year) ?? NaN,
    }));
  const climate = normal(
    series("senorge_temperature_monthly_stations"),
    series("senorge_precipitation_monthly_stations"),
    years,
  );
  if (!climate) return null;

  const freezing = yearly("senorge_freezing_days_yearly_stations");
  const growing = yearly("senorge_growing_days_yearly_stations");
  const heavy = yearly("senorge_heavy_precipitation_days_yearly_stations");
  const days = [...freezing.keys()]
    .filter((year) => growing.has(year) && heavy.has(year))
    .sort((a, b) => a - b)
    .map((year) => ({
      year,
      freezing: freezing.get(year) ?? 0,
      growing: growing.get(year) ?? 0,
      heavy: heavy.get(year) ?? 0,
    }));

  const extreme = (id: string, higher: boolean): Extreme =>
    [...yearly(id)].reduce<Extreme>(
      (best, [year, value]) =>
        (higher ? value > best.value : value < best.value)
          ? { value, year }
          : best,
      { value: higher ? -Infinity : Infinity, year: NaN },
    );
  return {
    climate,
    days,
    records: {
      warmest: extreme("senorge_warmest_day_yearly_stations", true),
      coldest: extreme("senorge_coldest_day_yearly_stations", false),
      wettest: extreme("senorge_wettest_day_yearly_stations", true),
    },
  };
}

/** Every station's 1991-2020 normal, by its OpenStreetMap id. */
export async function loadNormals(): Promise<Map<string, Climate>> {
  const normals = new Map<string, Climate>();
  for (const [station, indicators] of await loadProfiles()) {
    const climate = normal(
      indicators.get("senorge_temperature_monthly_stations") ?? [],
      indicators.get("senorge_precipitation_monthly_stations") ?? [],
    );
    if (climate) normals.set(station, climate);
  }
  return normals;
}
