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

// Each station's cards, by OpenStreetMap id and then card id, each a series of periods.
type Cards = Map<string, MonthValue[]>;
let profiles: Promise<Map<string, Cards>> | undefined;

/** Every station's profile, read on first use. */
function loadProfiles(): Promise<Map<string, Cards>> {
  profiles ??= readProfiles().catch((reason: unknown) => {
    profiles = undefined; // let a later call try again
    throw reason;
  });
  return profiles;
}

async function readProfiles(): Promise<Map<string, Cards>> {
  const response = await fetch(`${baseUrl}/tables/${PROFILE}/data.parquet`, {
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`Station profiles: ${response.status}`);
  const rows = (await parquetReadObjects({
    file: await response.arrayBuffer(),
    columns: ["collection_id", "card", "feature_id", "period", "value"],
    compressors,
  })) as {
    collection_id: string;
    card: string;
    feature_id: string;
    period: Date | string;
    value: number | null;
  }[];
  const stations = new Map<string, Cards>();
  for (const row of rows) {
    if (row.collection_id !== COLLECTION || typeof row.value !== "number")
      continue;
    const start =
      row.period instanceof Date
        ? row.period.toISOString()
        : String(row.period);
    const cards =
      stations.get(row.feature_id) ?? new Map<string, MonthValue[]>();
    const series = cards.get(row.card) ?? [];
    series.push({
      year: Number(start.slice(0, 4)),
      month: Number(start.slice(5, 7)),
      value: row.value,
    });
    cards.set(row.card, series);
    stations.set(row.feature_id, cards);
  }
  // A table keeps a feature's rows together, but not in period order.
  for (const cards of stations.values()) {
    for (const series of cards.values())
      series.sort((a, b) => a.year - b.year || a.month - b.month);
  }
  return stations;
}

/** A station's stored climate: its 1991-2020 normal, its years, its day counts and its records. */
export async function loadStationClimate(
  osm: string,
): Promise<StationClimate | null> {
  const cards = (await loadProfiles()).get(osm);
  if (!cards) return null;
  const series = (id: string) => cards.get(id) ?? [];
  const yearly = (id: string) =>
    new Map(
      series(id)
        .filter((row) => row.year >= FIRST_YEAR)
        .map((row) => [row.year, row.value]),
    );

  const temperature = yearly("temperature_yearly");
  const precipitation = yearly("precipitation_yearly");
  const years = [...temperature.keys()]
    .filter((year) => precipitation.has(year))
    .sort((a, b) => a - b)
    .map((year) => ({
      year,
      temperature: temperature.get(year) ?? NaN,
      precipitation: precipitation.get(year) ?? NaN,
    }));
  const climate = normal(
    series("temperature_monthly"),
    series("precipitation_monthly"),
    years,
  );
  if (!climate) return null;

  const freezing = yearly("freezing_days");
  const growing = yearly("growing_days");
  const heavy = yearly("heavy_precipitation_days");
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
      warmest: extreme("warmest_day", true),
      coldest: extreme("coldest_day", false),
      wettest: extreme("wettest_day", true),
    },
  };
}

/** Every station's 1991-2020 normal, by its OpenStreetMap id. */
export async function loadNormals(): Promise<Map<string, Climate>> {
  const normals = new Map<string, Climate>();
  for (const [station, cards] of await loadProfiles()) {
    const climate = normal(
      cards.get("temperature_monthly") ?? [],
      cards.get("precipitation_monthly") ?? [],
    );
    if (climate) normals.set(station, climate);
  }
  return normals;
}
