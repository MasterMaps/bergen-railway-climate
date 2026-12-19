import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { baseUrl } from "./api/client";
import { normal, type Climate, type MonthValue } from "./climate";

// The tables of seNorge's values at each station (scripts/station_tables.py), each read as its
// Parquet file, all at once and once per visit, so moving between stations needs no request.
const COLLECTION = "bergen_line_stations";
const TABLES = [
  "senorge_temperature_monthly_stations",
  "senorge_precipitation_monthly_stations",
  "senorge_temperature_yearly_stations",
  "senorge_precipitation_yearly_stations",
  "senorge_freezing_days_yearly_stations",
  "senorge_growing_days_yearly_stations",
  "senorge_heavy_precipitation_days_yearly_stations",
  "senorge_warmest_day_yearly_stations",
  "senorge_coldest_day_yearly_stations",
  "senorge_wettest_day_yearly_stations",
];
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

// Each station's series, by OpenStreetMap id and then table id.
type Series = Map<string, MonthValue[]>;
let stations: Promise<Map<string, Series>> | undefined;

/** Every station's series, read on first use. */
function loadStations(): Promise<Map<string, Series>> {
  stations ??= readStations().catch((reason: unknown) => {
    stations = undefined; // let a later call try again
    throw reason;
  });
  return stations;
}

async function readStations(): Promise<Map<string, Series>> {
  const tables = await Promise.all(
    TABLES.map(async (table) => [table, await readTable(table)] as const),
  );
  const result = new Map<string, Series>();
  for (const [table, values] of tables) {
    for (const [station, periods] of values) {
      const series = result.get(station) ?? new Map<string, MonthValue[]>();
      series.set(table, periods);
      result.set(station, series);
    }
  }
  return result;
}

type Row = {
  collection_id: string;
  collection_version: string | null;
  feature_id: string;
  period_start: Date | string;
  value: number | null;
};

/** One table's values by station, in period order, for the collection's latest version only. */
async function readTable(table: string): Promise<Map<string, MonthValue[]>> {
  const response = await fetch(`${baseUrl}/tables/${table}/data.parquet`, {
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`${table}: ${response.status}`);
  const rows = (
    (await parquetReadObjects({
      file: await response.arrayBuffer(),
      columns: [
        "collection_id",
        "collection_version",
        "feature_id",
        "period_start",
        "value",
      ],
      compressors,
    })) as Row[]
  ).filter((row) => row.collection_id === COLLECTION);
  // A table keeps the rows of earlier versions of the collection until they are computed again.
  const latest = rows.reduce<string>(
    (last, row) =>
      (row.collection_version ?? "") > last
        ? (row.collection_version ?? "")
        : last,
    "",
  );
  const byStation = new Map<string, MonthValue[]>();
  for (const row of rows) {
    if ((row.collection_version ?? "") !== latest) continue;
    if (typeof row.value !== "number") continue;
    const start =
      row.period_start instanceof Date
        ? row.period_start.toISOString()
        : String(row.period_start);
    const series = byStation.get(row.feature_id) ?? [];
    series.push({
      year: Number(start.slice(0, 4)),
      month: Number(start.slice(5, 7)),
      value: row.value,
    });
    byStation.set(row.feature_id, series);
  }
  for (const series of byStation.values())
    series.sort((a, b) => a.year - b.year || a.month - b.month);
  return byStation;
}

/** A station's stored climate: its 1991-2020 normal, its years, its day counts and its records. */
export async function loadStationClimate(
  osm: string,
): Promise<StationClimate | null> {
  const station = (await loadStations()).get(osm);
  if (!station) return null;
  const series = (id: string) => station.get(id) ?? [];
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
  for (const [station, series] of await loadStations()) {
    const climate = normal(
      series.get("senorge_temperature_monthly_stations") ?? [],
      series.get("senorge_precipitation_monthly_stations") ?? [],
    );
    if (climate) normals.set(station, climate);
  }
  return normals;
}
