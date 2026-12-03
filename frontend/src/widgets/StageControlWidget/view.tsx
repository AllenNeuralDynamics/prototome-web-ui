import type { ResourcesForContract } from "@/widgets/framework";
import { getAxisColor } from "@/utils/colorGrabber";
import type { AxisVariableMapping } from "@/types/configTypes";
import {
  Badge,
  Box,
  Button,
  Card,
  Group,
  NumberInput,
  RangeSlider,
  Slider,
  Stack,
  Text,
} from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import {
  IconCaretDownFilled,
  IconCaretLeftFilled,
  IconCaretRightFilled,
  IconCaretUpFilled,
} from "@tabler/icons-react";
import { useEffect, useState, type CSSProperties } from "react";
import { StageControlWidgetContract } from "./contract";

type Resources = ResourcesForContract<typeof StageControlWidgetContract>;

export type StageControlWidgetProps = Resources & {
  instanceId: string;
  unit?: string;
  // Maps each axis to the prototome config keys marked on its bar.
  axisVariableMapping?: AxisVariableMapping;
};

// Names of the two ends of an axis bar, and the arrows that move toward
// them. `left` is the left end of a horizontal bar and the lower end of a
// vertical one: always Back, or Bottom.
const HORIZONTAL_ENDS = {
  left: { label: "Back", Arrow: IconCaretLeftFilled },
  right: { label: "Front", Arrow: IconCaretRightFilled },
};
const VERTICAL_ENDS = {
  left: { label: "Bottom", Arrow: IconCaretDownFilled },
  right: { label: "Top", Arrow: IconCaretUpFilled },
};

// Where each axis card sits around the prototome drawing, as in the
// instrument's own GUI: Z upright on the right, Y below, the rest above.
type Side = "top" | "bottom" | "right";
const AXIS_SIDES: Record<string, Side> = { Z: "right", Y: "bottom" };
const sideOf = (axis: string): Side => AXIS_SIDES[axis] ?? "top";

// The axes that have the "go to limit" and "go to middle" buttons, and their
// soft limits marked on the bar. The others can only be stepped, or sent to a
// typed position.
const GO_TO_AXES = new Set(["Z"]);

// Short names for the prototome config values marked on an axis bar.
const SET_POINT_NAMES: Record<string, string> = {
  top_position_mm: "top",
  ep_cut_top: "cut top",
  ep_cut_bottom: "cut bottom",
  bottom_position_mm: "bottom",
};

// Fewest pixels between two labels beside a vertical bar.
const LABEL_GAP = 16;

// How far one step moves a thumb of the soft-limits bar, in the axis unit.
const LIMITS_STEP = 0.01;

// axes_inversed from the prototome config: { axis: true | false }.
const parseAxesInversed = (config: unknown): Record<string, boolean> => {
  const reported = (config as { axes_inversed?: unknown } | null | undefined)
    ?.axes_inversed;
  if (typeof reported !== "object" || reported === null) return {};
  return Object.fromEntries(
    Object.entries(reported).map(([axis, value]) => [axis, value === true]),
  );
};

// axis_settings from the prototome config. Per axis, all optional: the unit
// of its positions, the highest speed to offer, and the soft limits: they
// can be changed here, and the "go to" buttons use them.
type AxisSettings = {
  unit?: string;
  maxSpeed?: number;
  travelRange?: [number, number];
};

const parseAxisSettings = (config: unknown): Record<string, AxisSettings> => {
  const reported = (config as { axis_settings?: unknown } | null | undefined)
    ?.axis_settings;
  if (typeof reported !== "object" || reported === null) return {};
  return Object.fromEntries(
    Object.entries(reported as Record<string, unknown>).map(([axis, raw]) => {
      const entry = (raw ?? {}) as Record<string, unknown>;
      const travel = entry.travel_range;
      const isPair =
        Array.isArray(travel) &&
        travel.length === 2 &&
        travel.every((value) => typeof value === "number");
      return [
        axis,
        {
          unit: typeof entry.unit === "string" ? entry.unit : undefined,
          maxSpeed:
            typeof entry.max_speed === "number" ? entry.max_speed : undefined,
          travelRange: isPair
            ? [Math.min(...travel), Math.max(...travel)]
            : undefined,
        },
      ];
    }),
  );
};

type SetPoint = { name: string; value: number };

// Push labels apart until none is closer than `gap` to the one before it,
// keeping each group of pushed labels centred on where it started.
// `positions` must be sorted.
const spreadLabels = (positions: number[], gap: number): number[] => {
  const out = [...positions];
  let start = 0;
  for (let i = 1; i <= out.length; i++) {
    if (i < out.length && out[i] < out[i - 1] + gap) {
      out[i] = out[i - 1] + gap;
      continue;
    }
    let drift = 0;
    for (let j = start; j < i; j++) drift += out[j] - positions[j];
    drift /= i - start;
    for (let j = start; j < i; j++) out[j] -= drift;
    start = i;
  }
  return out;
};

export const StageControlWidgetView = ({
  unit = "mm",
  axisVariableMapping = {},
  stagePositions,
  axisVelocities,
  getAxisVelocities,
  getPrototomeConfig,
  prototomeConfigUpdates,
  prototomeState,
  getPrototomeState,
  getAxisTravelRanges,
  getAxisMaxVelocity,
  setAxisPosition,
  moveAxisRelative,
  setAxisMaxVelocity,
  setAxisTravelRange,
  stopAxis,
}: StageControlWidgetProps) => {
  // Local state
  // -------------------------------
  const [maxVelocities, setMaxVelocities] = useState<Record<string, number>>();

  // Derived values
  // -------------------------------
  // Backend schemas are untyped, so narrow here.
  const positions = stagePositions.data as Record<string, number> | null;
  // Pushed speeds win; the one-time read covers the moment before the
  // first push arrives.
  const velocities = (axisVelocities.data ?? getAxisVelocities.data) as
    | Record<string, number>
    | null
    | undefined;
  const ranges = getAxisTravelRanges.data as
    | Record<string, number[]>
    | undefined;
  // The same goes for the prototome config, so a limit or set point changed
  // at the instrument shows up here.
  const config = (prototomeConfigUpdates.data ?? getPrototomeConfig.data) as
    | Record<string, unknown>
    | null
    | undefined;
  // An axis that is not listed is treated as not inverted.
  const axesInversed = parseAxesInversed(config);
  const axisSettings = parseAxisSettings(config);
  const setPointsOf = (axis: string): SetPoint[] =>
    (axisVariableMapping[axis] ?? []).flatMap((key) => {
      const value = config?.[key];
      return typeof value === "number"
        ? [{ name: SET_POINT_NAMES[key] ?? key, value }]
        : [];
    });

  // Effects
  // -------------------------------
  const axes = Object.keys(positions ?? []);
  const axesKey = axes.join(",");
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      axes.map(async (axis) => {
        const max = await getAxisMaxVelocity.callAsync({ logical_axis: axis });
        return [axis, max as number] as const;
      }),
    ).then((entries) => {
      if (!cancelled) setMaxVelocities(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axesKey]);
  // Read the state again each time this page is opened: a cached read can
  // be older than a change made since.
  useEffect(() => {
    getPrototomeState.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!positions || !axes.every((axis) => axis in positions)) return null;
  if (!ranges || !velocities || !maxVelocities) return null;

  const card = (axis: string) => (
    <AxisControlCard
      key={axis}
      axis={axis}
      vertical={sideOf(axis) === "right"}
      goTo={GO_TO_AXES.has(axis)}
      unit={axisSettings[axis]?.unit ?? unit}
      inversed={axesInversed[axis] ?? false}
      position={positions[axis]}
      velocity={velocities[axis] ?? 0}
      // The configured cap, but never above what the stage can do.
      maxVelocity={Math.min(
        axisSettings[axis]?.maxSpeed ?? Infinity,
        maxVelocities[axis],
      )}
      // An axis whose settings give no speed cap has no speed control at the
      // instrument either. One without any settings keeps the control.
      showVelocity={
        !(axis in axisSettings) || axisSettings[axis].maxSpeed !== undefined
      }
      range={ranges[axis] ?? [0, 100]}
      softLimits={axisSettings[axis]?.travelRange}
      setPoints={setPointsOf(axis)}
      setAxisPosition={setAxisPosition}
      moveAxisRelative={moveAxisRelative}
      setAxisMaxVelocity={setAxisMaxVelocity}
      setAxisTravelRange={setAxisTravelRange}
      stopAxis={stopAxis}
    />
  );
  const onSide = (side: Side) => axes.filter((axis) => sideOf(axis) === side);
  const rightAxes = onSide("right");

  return (
    <Group
      align="stretch"
      wrap="nowrap"
      gap="md"
      style={{ width: "min(1080px, 96vw)" }}
    >
      <Stack gap="md" style={{ flex: 1, minWidth: 0 }}>
        {onSide("top").map(card)}
        <PrototomeDrawing
          state={stateOf(prototomeState.data, getPrototomeState.data)}
        />
        {onSide("bottom").map(card)}
      </Stack>
      {rightAxes.length > 0 && (
        <Stack gap="md" w={400}>
          {rightAxes.map(card)}
        </Stack>
      )}
    </Group>
  );
};

// --------------------------------------------------------------------------------
//  Prototome drawing
// --------------------------------------------------------------------------------

// A Mantine colour name or a CSS colour, as a CSS colour.
const cssColor = (color: string) =>
  color.startsWith("#") ? color : `var(--mantine-color-${color}-6)`;

// The stages as seen from the side, each in the colour of its axis card.
const DRAWING_PARTS = [
  { axis: "Y", label: "Y (coarse)", x: 0, y: 80, width: 120, height: 40 },
  { axis: "Piezo", label: "Piezo", x: 40, y: 60, width: 70, height: 20 },
  { axis: "Z", label: "Z", x: 130, y: 0, width: 40, height: 120 },
];

// Names of the ends of the two stages that have them, as on their axis
// cards: under the ends of Y, and to the right of the ends of Z.
const DRAWING_END_LABELS = [
  { text: HORIZONTAL_ENDS.left.label, x: 0, y: 129, anchor: "start" },
  { text: HORIZONTAL_ENDS.right.label, x: 120, y: 129, anchor: "end" },
  { text: VERTICAL_ENDS.right.label, x: 174, y: 4, anchor: "start" },
  { text: VERTICAL_ENDS.left.label, x: 174, y: 116, anchor: "start" },
] as const;

// The state in a state message, [name, state], or else the state that was
// read when the page opened; null when there is neither.
const stateOf = (message: unknown, read: unknown): string | null => {
  if (Array.isArray(message) && typeof message[1] === "string")
    return message[1];
  return typeof read === "string" ? read : null;
};

// `state` is the state of the cut cycle, shown in the top left corner;
// null when the instrument has not reported one.
const PrototomeDrawing = ({ state }: { state: string | null }) => (
  <Card
    shadow="xs"
    padding="md"
    radius="md"
    withBorder
    className="bg-gray-50"
    style={{ position: "relative" }}
  >
    <Badge
      variant="light"
      color={state === null || state === "Pause" ? "gray" : "green"}
      title="State of the Prototome's cut cycle"
      style={{ position: "absolute", top: 10, left: 10 }}
    >
      {state === null ? "State unknown" : state.replace(/_/g, " ")}
    </Badge>
    <svg
      viewBox="-1 -1 206 134"
      role="img"
      aria-label="Prototome stages: Y at the bottom, from Back on the left to Front on the right, Piezo on top of it, Z upright on the right, from Bottom to Top"
      style={{ display: "block", height: 208, margin: "0 auto" }}
    >
      {DRAWING_PARTS.map(({ axis, label, x, y, width, height }) => {
        const color = cssColor(getAxisColor(axis));
        return (
          <g key={axis}>
            <rect
              x={x}
              y={y}
              width={width}
              height={height}
              fill={color}
              fillOpacity={0.2}
              stroke={color}
            />
            <text
              x={x + width / 2}
              y={y + height / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={9}
              fill="var(--mantine-color-text)"
            >
              {label}
            </text>
          </g>
        );
      })}
      {DRAWING_END_LABELS.map(({ text, x, y, anchor }) => (
        <text
          key={text}
          x={x}
          y={y}
          textAnchor={anchor}
          dominantBaseline="central"
          fontSize={8}
          fill="var(--mantine-color-dimmed)"
        >
          {text}
        </text>
      ))}
    </svg>
  </Card>
);

// --------------------------------------------------------------------------------
//  Axis control card
// --------------------------------------------------------------------------------

type AxisControlCardProps = Pick<
  Resources,
  | "setAxisPosition"
  | "moveAxisRelative"
  | "setAxisMaxVelocity"
  | "setAxisTravelRange"
  | "stopAxis"
> & {
  axis: string;
  // Draw the bar upright, with the controls beside it.
  vertical: boolean;
  // Offer the "go to limit" and "go to middle" buttons, and mark the soft
  // limits on the bar.
  goTo: boolean;
  unit: string;
  inversed: boolean;
  position: number;
  velocity: number;
  maxVelocity: number;
  showVelocity: boolean;
  range: number[];
  // The soft limits of the axis, which can be changed here. An axis without
  // them has no control for them, and its "go to limit" buttons would go to
  // the ends of the travel range.
  softLimits: [number, number] | undefined;
  setPoints: SetPoint[];
};

const AxisControlCard = ({
  axis,
  vertical,
  goTo,
  unit,
  inversed,
  position,
  velocity,
  maxVelocity,
  showVelocity,
  range,
  softLimits,
  setPoints,
  setAxisPosition,
  moveAxisRelative,
  setAxisMaxVelocity,
  setAxisTravelRange,
  stopAxis,
}: AxisControlCardProps) => {
  // Local state
  // -------------------------------
  // The slider value while it is being dragged.
  const [velocityDrag, setVelocityDrag] = useState<number | null>(null);
  // The speed just sent, shown until the instrument reports a new speed.
  // `basis` is the speed that was reported when it was sent.
  const [velocitySent, setVelocitySent] = useState<{
    value: number;
    basis: number;
  } | null>(null);
  // The same two for the soft limits, as [lower, upper].
  const [limitsDrag, setLimitsDrag] = useState<[number, number] | null>(null);
  const [limitsSent, setLimitsSent] = useState<{
    value: [number, number];
    basis: [number, number];
  } | null>(null);
  const [posInput, setPosInput] = useState<number | undefined>();
  const [stepSizeInput, setStepSizeInput] = useState<number | undefined>();
  // Height of the upright bar, to keep the labels beside it apart.
  const { ref: barRef, height: barHeight } = useElementSize();

  // Derived state
  // -------------------------------
  // The travel range reported by the instrument. It is a property of the
  // stage, so it is shown but cannot be edited here.
  const [min, max] = range;
  // The bar spans exactly the travel range; guard against a zero-length one.
  const barMax = max > min ? max : min + 1;
  const [reportedMin, reportedMax] = softLimits ?? [min, max];
  const [softMin, softMax] =
    limitsDrag ??
    (limitsSent &&
    limitsSent.basis[0] === reportedMin &&
    limitsSent.basis[1] === reportedMax
      ? limitsSent.value
      : [reportedMin, reportedMax]);
  const canStep = typeof stepSizeInput === "number" && stepSizeInput > 0;
  // Right (or up) arrow is a positive move and the right (or top) end of the
  // bar is the max, unless the axis is inverted: then both are swapped, so an
  // arrow always moves the thumb the way it points and the left end stays Back.
  const ends = vertical ? VERTICAL_ENDS : HORIZONTAL_ENDS;
  const left = {
    ...ends.left,
    value: inversed ? max : min,
    limit: inversed ? softMax : softMin,
    sign: inversed ? (1 as const) : (-1 as const),
  };
  const right = {
    ...ends.right,
    value: inversed ? min : max,
    limit: inversed ? softMin : softMax,
    sign: inversed ? (-1 as const) : (1 as const),
  };
  const middle = parseFloat(((softMin + softMax) / 2).toFixed(3));
  // Where a position sits on the bar; labels still show the real position.
  const toBar = (value: number) => {
    const clamped = Math.min(barMax, Math.max(min, value));
    return inversed ? min + barMax - clamped : clamped;
  };
  // And back: the position that a point on the bar stands for.
  const fromBar = (value: number) => (inversed ? min + barMax - value : value);
  // The two thumbs of the soft-limits bar as soft limits, lower one first.
  // The bar snaps both thumbs to its step, so a thumb that was not moved
  // keeps the exact limit it had.
  const toLimits = (a: number, b: number): [number, number] => {
    const limitAt = (bar: number, current: number) =>
      Math.abs(bar - toBar(current)) < LIMITS_STEP / 2
        ? current
        : parseFloat(fromBar(bar).toFixed(3));
    const x = limitAt(a, inversed ? softMax : softMin);
    const y = limitAt(b, inversed ? softMin : softMax);
    return [Math.min(x, y), Math.max(x, y)];
  };
  // The same, as a share of the bar from its left (or lower) end.
  const share = (value: number) => (toBar(value) - min) / (barMax - min);
  const withUnit = (value: number) => `${value.toFixed(2)} ${unit}`;
  const shown = parseFloat(position.toFixed(3));
  const displayVelocity =
    velocityDrag ??
    (velocitySent && velocitySent.basis === velocity
      ? velocitySent.value
      : velocity);
  const color = getAxisColor(axis);

  // Marks on the bar: the two soft limits where the axis has "go to" buttons,
  // then any set point inside the range.
  const limitMarks = [
    {
      at: left.limit,
      text: `${left.label} limit: ${withUnit(left.limit)}`,
      end: "left" as const,
    },
    {
      at: right.limit,
      text: `${right.label} limit: ${withUnit(right.limit)}`,
      end: "right" as const,
    },
  ];
  const marks = [
    ...(goTo ? limitMarks : []),
    ...setPoints
      .filter(({ value }) => value >= min && value <= barMax)
      .map(({ name, value }) => ({
        at: value,
        text: `${name}: ${withUnit(value)}`,
        end: undefined,
      })),
  ].sort((a, b) => share(a.at) - share(b.at));
  // Beside an upright bar the labels are moved apart where marks are close.
  const labelTops = marks.map(({ at }) => (1 - share(at)) * barHeight);
  const spreadTops = spreadLabels([...labelTops].reverse(), LABEL_GAP).reverse();
  const markLabel = (index: number) => {
    const { at, text, end } = marks[index];
    let style: CSSProperties;
    if (vertical) {
      style = {
        display: "inline-block",
        transform: `translateY(${spreadTops[index] - labelTops[index]}px)`,
      };
    } else if (end) {
      // Under a horizontal bar the label hangs from its mark (see the bar's
      // markLabel style). A limit's label sits outside the limits when there
      // is room for it there, so the two labels do not run into each other.
      const outside = end === "left" ? share(at) > 0.25 : share(at) < 0.75;
      const toRight = (end === "right") === outside;
      style = { position: "absolute", top: 0, [toRight ? "left" : "right"]: 6 };
    } else {
      style = {
        position: "absolute",
        top: 0,
        left: 0,
        transform: "translateX(-50%)",
      };
    }
    return (
      <Text
        component="span"
        size="xs"
        fw={end ? 500 : undefined}
        c={end ? undefined : "dimmed"}
        style={{ whiteSpace: "nowrap", ...style }}
      >
        {text}
      </Text>
    );
  };

  // Handlers
  // -------------------------------
  const moveTo = (value: number) =>
    setAxisPosition.call({ logical_axis: axis, position: value });

  // One step from wherever the stage is now. The instrument does the adding,
  // so quick presses cannot start from a stale position. The "position" box
  // is for absolute moves only and is left alone.
  const step = (direction: 1 | -1) => {
    if (!canStep) return;
    moveAxisRelative.call({
      logical_axis: axis,
      distance: direction * stepSizeInput,
    });
  };

  // Parts shared by the two layouts
  // -------------------------------
  const header = (
    <Group justify="space-between" mb="xs" wrap="nowrap">
      <Group gap="sm" wrap="nowrap">
        <Badge
          size="lg"
          color={color}
          variant="filled"
          className="w-16 text-center"
        >
          {axis.toUpperCase()}
        </Badge>
        <Text size="xl" fw={600}>
          {position?.toFixed(3) || 0} {unit}
        </Text>
      </Group>
      <Button
        size="xs"
        color={color}
        onClick={() => stopAxis.call({ logical_axis: axis })}
      >
        Stop
      </Button>
    </Group>
  );

  // The position on the travel range, with the limits and set points marked.
  const bar = (
    <Slider
      orientation={vertical ? "vertical" : "horizontal"}
      h={vertical ? "100%" : undefined}
      min={min}
      max={barMax}
      color={color}
      value={toBar(shown)}
      label={() => shown}
      labelAlwaysOn
      marks={marks.map(({ at }, index) => ({
        value: toBar(at),
        label: markLabel(index),
      }))}
      styles={{
        bar: { backgroundColor: "transparent" },
        mark: { borderColor: cssColor(color) },
        // Without a width, a label hangs from its mark instead of being
        // centred on it, so a label at the end of the bar stays inside
        // the card.
        markLabel: vertical ? undefined : { width: 0 },
        // On an upright bar the position goes to the left of the thumb, so
        // it does not cover the mark labels on the right.
        label: vertical
          ? { left: "auto", right: "calc(100% + 6px)", whiteSpace: "nowrap" }
          : undefined,
      }}
    />
  );

  // Each "go to" button is named after the limit it goes to.
  const goToLimit = (end: typeof left | typeof right) => (
    <Button color={color} variant="light" onClick={() => moveTo(end.limit)}>
      Go to {end.label} Limit
    </Button>
  );
  const goToMiddle = (
    <Button color={color} onClick={() => moveTo(middle)}>
      Go to Middle
    </Button>
  );

  // Each step button is named after the end it moves toward.
  const stepButton = (end: typeof left | typeof right, filled: boolean) => (
    <Button
      color={color}
      variant={filled ? "filled" : "light"}
      disabled={!canStep}
      title={`One step toward ${end.label}, a ${end.sign > 0 ? "positive" : "negative"} move from the current position`}
      leftSection={
        vertical || end === left ? <end.Arrow size={16} /> : undefined
      }
      rightSection={
        !vertical && end === right ? <end.Arrow size={16} /> : undefined
      }
      onClick={() => step(end.sign)}
    >
      {end.label}
    </Button>
  );
  const stepInput = (
    <NumberInput
      w={vertical ? undefined : 120}
      placeholder="step size"
      hideControls
      suffix={unit}
      value={stepSizeInput}
      onChange={(val) => {
        if (typeof val === "number") setStepSizeInput(val);
      }}
    />
  );
  const positionInput = (
    <NumberInput
      w={vertical ? undefined : 120}
      min={min}
      max={max}
      value={posInput}
      placeholder="position"
      hideControls
      suffix={unit}
      decimalScale={4}
      onChange={(val) => {
        if (typeof val === "number") setPosInput(val);
      }}
    />
  );
  const moveButton = (
    <Button
      color={color}
      onClick={() => {
        if (typeof posInput === "number") moveTo(posInput);
      }}
    >
      Move
    </Button>
  );

  // The soft limits, on a bar laid out like the position bar: the left thumb
  // is the Back (or Bottom) limit. Only for an axis that has them.
  const limitsControl = softLimits && (
    <Box mt="md">
      <Group mb="xs">
        <Text size="sm">Soft limits</Text>
        <Text size="sm" c="dimmed">
          {left.label}: {withUnit(left.limit)}, {right.label}:{" "}
          {withUnit(right.limit)}
        </Text>
      </Group>
      <Box mx={vertical ? undefined : "xs"}>
        <RangeSlider
          color={color}
          min={min}
          max={barMax}
          step={LIMITS_STEP}
          minRange={0}
          value={[toBar(left.limit), toBar(right.limit)]}
          // The two limits are written above the bar, so the thumbs carry
          // no label of their own.
          label={null}
          onChange={([a, b]) => setLimitsDrag(toLimits(a, b))}
          // Send once, when the drag ends, not on every step of it.
          onChangeEnd={([a, b]) => {
            const value = toLimits(a, b);
            const sent = {
              value,
              basis: [reportedMin, reportedMax] as [number, number],
            };
            setLimitsDrag(null);
            setLimitsSent(sent);
            setAxisTravelRange.call({
              logical_axis: axis,
              lower: value[0],
              upper: value[1],
            });
            // If the instrument never reports a change (e.g. the request was
            // refused), fall back to what it does report.
            setTimeout(
              () => setLimitsSent((cur) => (cur === sent ? null : cur)),
              3000,
            );
          }}
        />
      </Box>
    </Box>
  );

  const velocityControl = showVelocity && (
    <Box mt="md">
      <Group mb="xs">
        <Text size="sm">Velocity</Text>
        <Text size="sm" c="dimmed">
          {displayVelocity?.toFixed(2) || 0} {unit}/s
        </Text>
      </Group>
      <Slider
        color={color}
        step={0.01}
        value={displayVelocity || 0}
        onChange={setVelocityDrag}
        // Send once, when the drag ends, not on every step of it.
        onChangeEnd={(val) => {
          const sent = { value: val, basis: velocity };
          setVelocityDrag(null);
          setVelocitySent(sent);
          setAxisMaxVelocity.call({ logical_axis: axis, speed: val });
          // If the instrument never reports a change (e.g. the request was
          // refused), fall back to what it does report.
          setTimeout(
            () => setVelocitySent((cur) => (cur === sent ? null : cur)),
            2000,
          );
        }}
        max={maxVelocity}
      />
    </Box>
  );

  if (vertical)
    return (
      <Card
        shadow="xs"
        padding="xs"
        radius="md"
        withBorder
        className="bg-gray-50"
        style={{ flex: 1, display: "flex", flexDirection: "column" }}
      >
        {header}
        <Group align="stretch" wrap="nowrap" gap="md" style={{ flex: 1 }}>
          {/* The bar, with the travel range at its two ends. */}
          <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
            <Text size="xs" c="dimmed">
              {right.label}: {withUnit(right.value)}
            </Text>
            <Box ref={barRef} pl={56} style={{ flex: 1, minHeight: 420 }}>
              {bar}
            </Box>
            <Text size="xs" c="dimmed">
              {left.label}: {withUnit(left.value)}
            </Text>
          </Stack>
          {/* Each "go to" button is level with the part of the bar it goes
              to; the step and absolute moves sit between them. */}
          <Stack justify={goTo ? "space-between" : "center"} gap="xl" w={170}>
            {goTo && goToLimit(right)}
            <Stack gap="xs">
              {stepButton(right, true)}
              {stepInput}
              {stepButton(left, false)}
            </Stack>
            {goTo && goToMiddle}
            <Stack gap="xs">
              {positionInput}
              {moveButton}
            </Stack>
            {goTo && goToLimit(left)}
          </Stack>
        </Group>
        {limitsControl}
        {velocityControl}
      </Card>
    );

  return (
    <Card
      shadow="xs"
      padding="xs"
      radius="md"
      withBorder
      className="bg-gray-50"
    >
      {header}
      {/* Room above the bar for the position, and below it for mark labels. */}
      <Box mt={36} mb={marks.length > 0 ? 30 : "xs"} mx="xs">
        {bar}
      </Box>
      {/* The two ends of the bar are the travel range. */}
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {left.label}: {withUnit(left.value)}
        </Text>
        <Text size="xs" c="dimmed">
          Travel range
        </Text>
        <Text size="xs" c="dimmed">
          {right.label}: {withUnit(right.value)}
        </Text>
      </Group>
      {goTo && (
        <Group justify="space-between" mt="xs">
          {goToLimit(left)}
          {goToMiddle}
          {goToLimit(right)}
        </Group>
      )}
      {/* Steps from the current position on the left, a move to a typed
          position on the right. On a narrow page the second group wraps. */}
      <Group justify="space-between" mt="md">
        <Group gap="xs" wrap="nowrap">
          {stepButton(left, false)}
          {stepInput}
          {stepButton(right, true)}
        </Group>
        <Group gap="xs" wrap="nowrap">
          {positionInput}
          {moveButton}
        </Group>
      </Group>
      {limitsControl}
      {velocityControl}
    </Card>
  );
};
