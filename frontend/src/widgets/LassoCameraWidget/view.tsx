import type { ResourcesForContract } from "@/widgets/framework";
import {
  DrawableCamera,
  type RoiBox,
  type RoiRect,
} from "@/components/ui/DrawableCamera/DrawableCamera";
import {
  Alert,
  Button,
  Group,
  Select,
  Slider,
  Stack,
  Text,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { LassoCameraWidgetContract } from "./contract";

// Colors offered by "Toggle Color", as the backend's [r, g, b].
const PALETTE: Array<[number, number, number]> = [
  [46, 213, 115],
  [255, 107, 107],
  [84, 160, 255],
  [255, 159, 67],
  [165, 94, 234],
];
const DEFAULT_COLOR = "rgb(128, 128, 128)";

type RoiFields = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The backend value is untyped, so keep only ROIs that have a full rectangle.
const toRoiBox = (name: string, fields: RoiFields): RoiBox | null => {
  const { left, top, width, height, color, shape, threshold } = fields;
  if (
    typeof left !== "number" ||
    typeof top !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number"
  )
    return null;
  const rgb =
    Array.isArray(color) &&
    color.length === 3 &&
    color.every((c) => typeof c === "number");
  return {
    id: name,
    name,
    left,
    top,
    width,
    height,
    color: rgb ? `rgb(${color.join(", ")})` : DEFAULT_COLOR,
    shape: shape === "ellipse" ? "ellipse" : "rectangle",
    threshold: typeof threshold === "number" ? threshold : null,
  };
};

export type LassoCameraWidgetProps = ResourcesForContract<
  typeof LassoCameraWidgetContract
> & {
  instanceId: string;
};

export const LassoCameraWidgetView = ({
  cameraLasso,
  startLivestream,
  stopLivestream,
  setAutoWb,
  getExposure,
  getGain,
  getRois,
  setRoi,
  roiChanged,
  setExposure,
  setGain,
}: LassoCameraWidgetProps) => {
  // Local state
  // -------------------------------
  const [exposureOverride, setExposureOverride] = useState<number | null>(null);
  const [gainOverride, setGainOverride] = useState<number | null>(null);
  const [selectedRoi, setSelectedRoi] = useState<string>("");
  // ROI changes received (or made here) since the last full fetch, by name.
  const [liveRois, setLiveRois] = useState<Record<string, RoiFields>>({});

  // ROIs
  // -------------------------------
  // getRois is the full picture at fetch time; liveRois holds later changes.
  const fetchedRois: Record<string, RoiFields> = isRecord(getRois.data)
    ? (getRois.data as Record<string, RoiFields>)
    : {};
  const roiNames = Object.keys(fetchedRois);
  const rois = roiNames
    .map((name) =>
      toRoiBox(name, { ...fetchedRois[name], ...(liveRois[name] ?? {}) }),
    )
    .filter((box): box is RoiBox => box !== null);
  const roiId = roiNames.includes(selectedRoi)
    ? selectedRoi
    : (roiNames[0] ?? "");

  // Derived values
  // -------------------------------
  // Backend schemas are untyped, so narrow here.
  const exposureValue =
    exposureOverride ??
    (typeof getExposure.data === "number" ? getExposure.data : 0);
  const gainValue =
    gainOverride ?? (typeof getGain.data === "number" ? getGain.data : 0);

  // Effects
  // -------------------------------
  // Changes made while this page was closed were missed, and the cached
  // answer may be up to a minute old: ask again every time the widget opens.
  useEffect(() => {
    getRois.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A fresh fetch is the truth; drop the changes collected before it.
  useEffect(() => {
    setLiveRois({});
  }, [getRois.data]);

  // An ROI changed on the instrument (drawn in its GUI, or set by any client).
  // The stream carries every window's ROIs; keep only the ones shown here.
  useEffect(() => {
    const message = roiChanged.data;
    if (!Array.isArray(message)) return;
    const [, name, fields] = message as unknown[];
    if (typeof name !== "string" || !isRecord(fields)) return;
    if (!isRecord(getRois.data) || !(name in getRois.data)) return;
    setLiveRois((previous) => ({
      ...previous,
      [name]: { ...(previous[name] ?? {}), ...fields },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roiChanged.data]);

  // Handlers
  // -------------------------------
  function handleExposureChange(value: number) {
    setExposureOverride(value);
    setExposure.call({ value });
  }

  function handleGainChange(value: number) {
    setGainOverride(value);
    setGain.call({ value });
  }

  // Show the change at once, then send it to the instrument. The instrument
  // answers on the roiChanged stream; on failure, reload what it really has.
  function updateRoi(name: string, fields: RoiFields) {
    setLiveRois((previous) => ({
      ...previous,
      [name]: { ...(previous[name] ?? {}), ...fields },
    }));
    setRoi.callAsync({ roi_name: name, roi: fields }).catch(() => {
      getRois.refetch();
    });
  }

  function handleRoiDrawn(name: string, rect: RoiRect) {
    updateRoi(name, { ...rect });
  }

  function handleToggleColor() {
    const current = rois.find((r) => r.id === roiId)?.color;
    const index = PALETTE.findIndex((c) => `rgb(${c.join(", ")})` === current);
    updateRoi(roiId, { color: PALETTE[(index + 1) % PALETTE.length] });
  }

  return (
    <Stack gap="xs">
      {/* Camera */}
      <Stack gap="xs">
        <DrawableCamera
          video={
            <video
              ref={cameraLasso.ref}
              muted
              autoPlay
              playsInline
              className="border"
              style={{
                display: "block",
                width: "100%",
                maxHeight: "35vh",
                objectFit: "contain",
                aspectRatio: "3 / 2",
              }}
            />
          }
          selectedRoi={roiId}
          onRoiDrawn={handleRoiDrawn}
          rois={rois}
        />
        {setRoi.error && (
          <Alert color="red" title="ROI was not saved" p="xs">
            {setRoi.error.message}
          </Alert>
        )}
        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            <Button size="compact-xs" onClick={() => startLivestream.call({})}>
              Start Camera
            </Button>
            <Button size="compact-xs" onClick={() => stopLivestream.call({})}>
              Stop Camera
            </Button>
          </Group>
          <Button
            size="compact-xs"
            onClick={() =>
              setAutoWb.call({ key: "enable_auto_white_balance", value: 1 })
            }
          >
            Enable Auto White Balance
          </Button>
        </Group>
      </Stack>

      {/* Sliders for exposure and gain */}
      <Stack gap="xl">
        <Group gap="l">
          <Text size="xs" className="min-w-40 text-right">
            Exposure Time (μs)
          </Text>
          <Slider
            size="xs"
            mb="sm"
            value={exposureValue}
            min={10}
            max={1000000}
            marks={[
              { value: 10, label: "10" },
              { value: 500000, label: "500k" },
              { value: 1000000, label: "1M" },
            ]}
            className="flex-1"
            onChange={handleExposureChange}
          />
        </Group>
        <Group gap="xl">
          <Text size="xs" className="min-w-40 text-right">
            Gain
          </Text>
          <Slider
            size="xs"
            mb="sm"
            value={gainValue}
            min={0}
            max={24}
            marks={[
              { value: 0, label: "0" },
              { value: 24, label: "24" },
            ]}
            className="flex-1"
            onChange={handleGainChange}
          />
        </Group>
      </Stack>

      <Group gap="xs" pt="5" grow>
        <Group gap="xs">
          <Text size="xs">Select ROI:</Text>
          <Select
            size="xs"
            value={roiId}
            data={roiNames}
            onChange={(value) => {
              if (value !== null) setSelectedRoi(value);
            }}
            clearable={false}
            allowDeselect={false}
          />
          <Button
            size="compact-xs"
            disabled={!roiId}
            onClick={handleToggleColor}
          >
            Toggle Color
          </Button>
        </Group>
      </Group>
    </Stack>
  );
};
