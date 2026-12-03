import { Box, Card, Group, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useEffect, useRef, useState } from "react";

// How far back the plot shows. The instrument's own plot keeps 200 samples
// of a signal sent ten times a second.
const WINDOW_MS = 20_000;
// How often to look for a new message, and how often to redraw while none
// arrives, so an old line still moves out of the plot.
const POLL_MS = 50;
const IDLE_REDRAW_MS = 500;
// Samples further apart than this are not joined: no message came in between.
const GAP_MS = 1_000;

const HEIGHT = 190;
const MARGIN = { top: 12, right: 76, bottom: 24, left: 52 };
const TIME_TICKS_S = [20, 15, 10, 5, 0];
// Fewest pixels between the labels of two reference lines.
const LABEL_GAP = 13;

const TEXT = "var(--mantine-color-dimmed)";
const GRID = "var(--mantine-color-default-border)";
const LINE = "var(--mantine-primary-color-filled)";

type Sample = { time: number; value: number };
type History = { now: number; samples: Sample[] };

// The messages of the last WINDOW_MS, each stamped when it was seen. A
// message that repeats the last value still counts, so a stalled encoder
// draws a flat line and a silent one draws nothing.
const useRecentSamples = (
  value: number | undefined,
  count: number,
): History => {
  const [history, setHistory] = useState<History>({ now: 0, samples: [] });
  const latest = useRef({ value, count });
  useEffect(() => {
    latest.current = { value, count };
  }, [value, count]);

  useEffect(() => {
    // A value that arrived before the plot was shown is not a new sample.
    let sampledCount = latest.current.count;
    const timer = setInterval(() => {
      const now = Date.now();
      const { value: current, count: received } = latest.current;
      const fresh = received !== sampledCount ? current : undefined;
      sampledCount = received;
      setHistory((previous) => {
        const idle =
          previous.samples.length === 0 ||
          now - previous.now < IDLE_REDRAW_MS;
        if (fresh === undefined && idle) return previous;
        const samples = previous.samples.filter(
          (sample) => now - sample.time <= WINDOW_MS,
        );
        if (fresh !== undefined) samples.push({ time: now, value: fresh });
        return { now, samples };
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  return history;
};

// The smallest of 1, 2 or 5 times a power of ten that gives about `target`
// steps over `span`.
const niceStep = (span: number, target: number) => {
  const raw = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return (
    [1, 2, 5, 10].map((m) => m * magnitude).find((step) => step >= raw) ?? raw
  );
};

type EncoderPlotProps = {
  // The latest encoder position, and how many messages have arrived.
  value: number | undefined;
  count: number;
  // Where the cut starts and ends, in the unit of the encoder position.
  cutTop: number | undefined;
  cutBottom: number | undefined;
};

// The microtome's encoder position over the last seconds, as in the
// instrument's own GUI. The unit depends on the microtome (a stage position
// on the Prototome, encoder counts on others), so none is shown and the
// scale follows the data.
export const EncoderPlot = ({
  value,
  count,
  cutTop,
  cutBottom,
}: EncoderPlotProps) => {
  const { now, samples } = useRecentSamples(value, count);
  const { ref, width } = useElementSize();
  // Where the pointer is over the plot, in pixels from its left edge.
  const [hoverX, setHoverX] = useState<number | null>(null);

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const plotBottom = MARGIN.top + plotHeight;

  const references = [
    { name: "cut top", value: cutTop },
    { name: "cut bottom", value: cutBottom },
  ].flatMap(({ name, value }) => (value === undefined ? [] : [{ name, value }]));

  // The scale covers the samples and the cut window, with some room around.
  const shown = [
    ...samples.map((sample) => sample.value),
    ...references.map((reference) => reference.value),
  ];
  const low = shown.length > 0 ? Math.min(...shown) : 0;
  const high = shown.length > 0 ? Math.max(...shown) : 1;
  const room =
    high - low > 1e-9 ? (high - low) * 0.08 : Math.max(Math.abs(high) * 0.05, 0.5);
  const [min, max] = [low - room, high + room];
  const step = niceStep(max - min, 4);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks: number[] = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step)
    ticks.push(tick);

  const xOf = (time: number) =>
    MARGIN.left + (1 - (now - time) / WINDOW_MS) * plotWidth;
  const yOf = (value: number) =>
    MARGIN.top + ((max - value) / (max - min)) * plotHeight;

  const path = samples
    .map(({ time, value }, index) => {
      const joined = index > 0 && time - samples[index - 1].time <= GAP_MS;
      return `${joined ? "L" : "M"}${xOf(time).toFixed(1)} ${yOf(value).toFixed(1)}`;
    })
    .join(" ");

  const last = samples.at(-1);
  const live = last !== undefined && now - last.time <= GAP_MS;
  // Whole numbers (encoder counts) are shown as such, positions to 1 um.
  const format = (value: number) =>
    samples.every((sample) => Number.isInteger(sample.value))
      ? String(value)
      : value.toFixed(3);

  // Labels of the reference lines, pushed apart when the lines are close.
  const referenceYs = references.map((reference) => yOf(reference.value));
  const labelYs =
    referenceYs.length === 2 &&
    Math.abs(referenceYs[0] - referenceYs[1]) < LABEL_GAP
      ? (() => {
          const middle = (referenceYs[0] + referenceYs[1]) / 2;
          const firstIsUpper = referenceYs[0] <= referenceYs[1];
          return [
            middle + (firstIsUpper ? -1 : 1) * (LABEL_GAP / 2),
            middle + (firstIsUpper ? 1 : -1) * (LABEL_GAP / 2),
          ];
        })()
      : referenceYs;

  // The sample nearest to the pointer.
  const hovered =
    hoverX === null
      ? undefined
      : samples.reduce<Sample | undefined>(
          (nearest, sample) =>
            nearest === undefined ||
            Math.abs(xOf(sample.time) - MARGIN.left - hoverX) <
              Math.abs(xOf(nearest.time) - MARGIN.left - hoverX)
              ? sample
              : nearest,
          undefined,
        );
  const hoveredX = hovered && xOf(hovered.time);
  const tooltipOnLeft = hoveredX !== undefined && hoveredX > width - 150;

  return (
    <Card
      shadow="xs"
      padding="md"
      radius="md"
      withBorder
      className="bg-gray-50"
    >
      <Group justify="space-between" mb="xs">
        <Text size="sm">Encoder position</Text>
        {live ? (
          <Text size="sm" fw={600} style={{ fontVariantNumeric: "tabular-nums" }}>
            {format(last.value)}
          </Text>
        ) : (
          <Text size="sm" c="dimmed">
            No signal
          </Text>
        )}
      </Group>
      <Box ref={ref} pos="relative" h={HEIGHT}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={
              live
                ? `Encoder position over the last ${WINDOW_MS / 1000} seconds, now ${format(last.value)}`
                : `Encoder position over the last ${WINDOW_MS / 1000} seconds, no signal`
            }
            style={{ display: "block" }}
          >
            {/* Grid and scale */}
            {ticks.map((tick) => (
              <g key={tick.toFixed(decimals)}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + plotWidth}
                  y1={yOf(tick)}
                  y2={yOf(tick)}
                  stroke={GRID}
                />
                <text
                  x={MARGIN.left - 8}
                  y={yOf(tick)}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={11}
                  fill={TEXT}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {tick.toFixed(decimals)}
                </text>
              </g>
            ))}
            {TIME_TICKS_S.map((seconds) => {
              const x = MARGIN.left + (1 - (seconds * 1000) / WINDOW_MS) * plotWidth;
              return (
                <text
                  key={seconds}
                  x={x}
                  y={plotBottom + 16}
                  textAnchor={
                    seconds === 0 ? "end" : seconds === 20 ? "start" : "middle"
                  }
                  fontSize={11}
                  fill={TEXT}
                >
                  {seconds === 0 ? "now" : `${seconds} s ago`}
                </text>
              );
            })}

            {/* Cut window */}
            {references.map(({ name, value }, index) => (
              <g key={name}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + plotWidth}
                  y1={yOf(value)}
                  y2={yOf(value)}
                  stroke={TEXT}
                  strokeDasharray="4 3"
                />
                <text
                  x={MARGIN.left + plotWidth + 6}
                  y={labelYs[index]}
                  dominantBaseline="central"
                  fontSize={11}
                  fill={TEXT}
                >
                  {name}
                </text>
              </g>
            ))}

            {/* Encoder position */}
            <path
              d={path}
              fill="none"
              stroke={LINE}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {live && (
              <circle cx={xOf(last.time)} cy={yOf(last.value)} r={4} fill={LINE} />
            )}
            {samples.length === 0 && (
              <text
                x={MARGIN.left + plotWidth / 2}
                y={MARGIN.top + plotHeight / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                fill={TEXT}
              >
                Waiting for the encoder position
              </text>
            )}

            {/* Pointer */}
            {hovered && hoveredX !== undefined && (
              <g>
                <line
                  x1={hoveredX}
                  x2={hoveredX}
                  y1={MARGIN.top}
                  y2={plotBottom}
                  stroke={TEXT}
                />
                <circle
                  cx={hoveredX}
                  cy={yOf(hovered.value)}
                  r={4}
                  fill={LINE}
                />
              </g>
            )}
            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={plotWidth}
              height={plotHeight}
              fill="transparent"
              onPointerMove={(event) =>
                setHoverX(
                  event.clientX -
                    event.currentTarget.getBoundingClientRect().left,
                )
              }
              onPointerLeave={() => setHoverX(null)}
            />
          </svg>
        )}
        {hovered && hoveredX !== undefined && (
          <Box
            pos="absolute"
            top={MARGIN.top}
            left={hoveredX + (tooltipOnLeft ? -10 : 10)}
            px="xs"
            py={4}
            style={{
              transform: tooltipOnLeft ? "translateX(-100%)" : undefined,
              pointerEvents: "none",
              whiteSpace: "nowrap",
              background: "var(--mantine-color-body)",
              border: `1px solid ${GRID}`,
              borderRadius: "var(--mantine-radius-sm)",
            }}
          >
            <Text size="sm" fw={600} style={{ fontVariantNumeric: "tabular-nums" }}>
              {format(hovered.value)}
            </Text>
            <Text size="xs" c="dimmed">
              {((now - hovered.time) / 1000).toFixed(1)} s ago
            </Text>
          </Box>
        )}
      </Box>
    </Card>
  );
};
