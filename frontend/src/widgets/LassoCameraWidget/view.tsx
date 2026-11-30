import type { ResourcesForContract } from "@/widgets/framework";
import { DrawableCamera } from "@/components/ui/DrawableCamera/DrawableCamera";
import { useCameraRois } from "@/hooks/use-camera-rois";
import {
  Alert,
  Button,
  Group,
  Select,
  Slider,
  Stack,
  Text,
} from "@mantine/core";
import { useState } from "react";
import { LassoCameraWidgetContract } from "./contract";

// Colors offered by "Toggle Color", as the backend's [r, g, b].
const PALETTE: Array<[number, number, number]> = [
  [46, 213, 115],
  [255, 107, 107],
  [84, 160, 255],
  [255, 159, 67],
  [165, 94, 234],
];
export type LassoCameraWidgetProps = ResourcesForContract<
  typeof LassoCameraWidgetContract
> & {
  instanceId: string;
};

export const LassoCameraWidgetView = ({
  cameraLasso: { ref: cameraVideoRef },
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

  // ROIs
  // -------------------------------
  const { rois, roiNames, updateRoi, redrawRoi } = useCameraRois(
    getRois,
    roiChanged,
    setRoi,
  );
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
              ref={cameraVideoRef}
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
          onRoiDrawn={redrawRoi}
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
