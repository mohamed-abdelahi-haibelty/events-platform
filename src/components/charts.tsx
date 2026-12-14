/*
 * Lightweight charts rendered on the server as SVG: no chart code reaches the browser.
 * Each chart has a text description for assistive technology and the same numbers in
 * a table under "Show the data". Shapes stretch with the width; text stays in HTML so
 * it never scales. Time runs left to right in both directions of writing.
 */

export type ChartPoint = { key: string; label: string; value: number };

type ChartProps = {
  points: readonly ChartPoint[];
  /** What the chart shows, for screen readers (the figure's accessible name). */
  description: string;
  /** "Show the data" and the table's two column headers. */
  dataLabel: string;
  columns: [string, string];
  formatValue: (value: number) => string;
};

const HEIGHT = 40;

/** First and last labels; `inset` (percent of the width) lines them up with centred columns. */
function Axis({ points, inset = 0 }: { points: readonly ChartPoint[]; inset?: number }) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  return (
    <div
      dir="ltr"
      className="flex justify-between text-xs text-muted-foreground tabular-nums"
      style={{ paddingInline: `${inset}%` }}
    >
      <span>{first.label}</span>
      {points.length > 1 ? <span>{last.label}</span> : null}
    </div>
  );
}

function DataTable({ points, dataLabel, columns, formatValue }: Omit<ChartProps, "description">) {
  return (
    <details className="text-small" data-rp-screen-only>
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">
        {dataLabel}
      </summary>
      <table className="w-full text-start">
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-1.5 text-start font-semibold">
              {columns[0]}
            </th>
            <th scope="col" className="py-1.5 text-end font-semibold">
              {columns[1]}
            </th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.key} className="border-b last:border-b-0">
              <td className="py-1.5 tabular-nums">{point.label}</td>
              <td className="py-1.5 text-end tabular-nums">{formatValue(point.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Frame({
  description,
  max,
  formatValue,
  children,
}: {
  description: string;
  max: number;
  formatValue: (value: number) => string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <span className="w-10 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
        {formatValue(max)}
      </span>
      <svg
        role="img"
        aria-label={description}
        viewBox={`0 0 100 ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-36 min-w-0 flex-1 overflow-visible"
      >
        <line
          x1="0"
          x2="100"
          y1={HEIGHT}
          y2={HEIGHT}
          className="stroke-border"
          vectorEffect="non-scaling-stroke"
        />
        {children}
      </svg>
    </div>
  );
}

/** A line over days (registrations over time); a single day is drawn as one column. */
export function LineChart(props: ChartProps) {
  const { points, description, formatValue } = props;
  if (points.length < 2) return <ColumnChart {...props} />;
  const max = Math.max(1, ...points.map((point) => point.value));
  const step = points.length > 1 ? 100 / (points.length - 1) : 0;
  const coordinates = points.map((point, index) => {
    const x = points.length > 1 ? index * step : 50;
    const y = HEIGHT - (point.value / max) * (HEIGHT - 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  return (
    <figure className="flex flex-col gap-2">
      <Frame description={description} max={max} formatValue={formatValue}>
        <polygon
          points={`0,${HEIGHT} ${coordinates.join(" ")} 100,${HEIGHT}`}
          className="fill-brand-sky"
        />
        <polyline
          points={coordinates.join(" ")}
          fill="none"
          strokeWidth="2.5"
          strokeLinejoin="round"
          className="stroke-primary"
          vectorEffect="non-scaling-stroke"
        />
      </Frame>
      <div className="ps-12">
        <Axis points={points} />
      </div>
      <DataTable {...props} />
    </figure>
  );
}

/** Columns per period (arrivals per hour). */
export function ColumnChart(props: ChartProps) {
  const { points, description, formatValue } = props;
  const max = Math.max(1, ...points.map((point) => point.value));
  // At least 12 slots, so a few columns stay narrow; the group is centred.
  const width = 100 / Math.max(points.length, 12);
  const offset = (100 - width * points.length) / 2;
  return (
    <figure className="flex flex-col gap-2">
      <Frame description={description} max={max} formatValue={formatValue}>
        {points.map((point, index) => {
          const height = (point.value / max) * (HEIGHT - 2);
          return (
            <rect
              key={point.key}
              x={offset + index * width + width * 0.15}
              y={HEIGHT - height}
              width={width * 0.7}
              height={height}
              className="fill-primary"
            />
          );
        })}
      </Frame>
      <div className="ps-12">
        <Axis points={points} inset={offset} />
      </div>
      <DataTable {...props} />
    </figure>
  );
}
