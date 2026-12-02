import type { ResourcesForContract } from "@/widgets/framework";
import { DrawableCamera } from "@/components/ui/DrawableCamera/DrawableCamera";
import { useCameraRois } from "@/hooks/use-camera-rois";
import { ControlRow } from "@/widgets/MicrotomeControlWidget/ControlRow";
import "@/widgets/MicrotomeControlWidget/assets/rjsf-spacing.css";
import {
  prototomeSchema,
  uiPrototomeSchema,
} from "@/widgets/MicrotomeControlWidget/PrototomeConfigTypes";
import { getAxisColor } from "@/utils/colorGrabber";
import type { PrototomeConfig } from "@/types/prototomeConfig";
import type { AxisVariableMapping } from "@/types/configTypes";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  FileButton,
  Group,
  Select,
  Slider,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import Form from "@rjsf/mantine";
import validator from "@rjsf/validator-ajv8";
import { useEffect, useMemo, useState } from "react";
import { MicrotomeControlWidgetContract } from "./contract";

type Resources = ResourcesForContract<typeof MicrotomeControlWidgetContract>;
type VisConfig = Record<string, Record<string, unknown>>;

export type MicrotomeControlWidgetProps = Resources & {
  instanceId: string;
  unit?: string;
  // Maps each prototome stage axis to the config keys shown as markers on its slider.
  axisVariableMapping: AxisVariableMapping;
};

// Backend schemas are untyped, so narrow here.
const asNumber = (value: unknown) =>
  typeof value === "number" ? value : undefined;

type PrototomeMode = "cutting" | "facing";

// The instrument reports its mode (approach_mode) alongside the config. Split it
// off, because the config form rejects keys that are not in its schema. The
// same goes for axes_inversed and axis_settings, which only the Stages tab uses.
const splitReported = (
  reported: unknown,
): { config: PrototomeConfig | null; mode: PrototomeMode | undefined } => {
  if (!reported || typeof reported !== "object")
    return { config: null, mode: undefined };
  const { approach_mode: mode, ...config } = reported as Record<
    string,
    unknown
  >;
  delete config.axes_inversed;
  delete config.axis_settings;
  return {
    config: config as unknown as PrototomeConfig,
    mode: mode === "cutting" || mode === "facing" ? mode : undefined,
  };
};

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

const buildVisConfig = (
  axes: string[],
  prototomeConfig: PrototomeConfig,
  axisVariableMapping: AxisVariableMapping,
): VisConfig =>
  Object.fromEntries(
    axes.map((axis) => {
      return [
        axis,
        Object.fromEntries(
          // An axis without set points may be left out of the mapping.
          (axisVariableMapping[axis] ?? []).map((key) => [
            key,
            prototomeConfig[key as keyof PrototomeConfig],
          ]),
        ),
      ];
    }),
  );

export const MicrotomeControlWidgetView = ({
  unit = "mm",
  axisVariableMapping,
  getPrototomeConfig,
  setPrototomeConfig,
  prototomeConfigUpdates,
  setPrototomeMode,
  prototomeState,
  startCutting,
  cutOne,
  stopCuttingSafely,
  stopCuttingNow,
  cameraPrototome: { ref: cameraVideoRef },
  startLivestream,
  stopLivestream,
  getExposure,
  getExposureMax,
  getExposureMin,
  getExposureStep,
  getGain,
  getGainMax,
  getGainMin,
  getGainStep,
  setExposure,
  setGain,
  getRois,
  setRoi,
  roiChanged,
  stagePositions,
  getAxisTravelRanges,
}: MicrotomeControlWidgetProps) => {
  // ROIs of the microtome camera, shown over the feed. Nothing is selected
  // at first, so a stray drag on the Home page cannot move an ROI.
  const { rois, roiNames, redrawRoi, cycleRoiColor } = useCameraRois(
    getRois,
    roiChanged,
    setRoi,
  );
  const [selectedRoi, setSelectedRoi] = useState<string | null>(null);
  const editedRoi =
    selectedRoi !== null && roiNames.includes(selectedRoi)
      ? selectedRoi
      : undefined;

  // Local state
  // -------------------------------
  const [exposureOverride, setExposureOverride] = useState<number | null>(null);
  const [gainOverride, setGainOverride] = useState<number | null>(null);
  const [exposureStepOverride, setExposureStepOverride] = useState<
    number | null
  >(null);
  const [gainStepOverride, setGainStepOverride] = useState<number | null>(null);
  // Set by file load or submit; otherwise the backend config is used. `basis` is the
  // pushed config that was current at the time, so a changed push supersedes it.
  const [localConfig, setLocalConfig] = useState<{
    config: PrototomeConfig;
    basis: PrototomeConfig | null;
  } | null>(null);

  // Derived values
  // -------------------------------
  // The instrument sends the whole reported config about once a second. Keep the
  // same object while its content is unchanged, so the form is not reset every tick.
  const pushed = splitReported(prototomeConfigUpdates.data);
  const initial = splitReported(getPrototomeConfig.data);
  const pushedJson = JSON.stringify(pushed.config);
  const pushedConfig = useMemo(
    () => JSON.parse(pushedJson) as PrototomeConfig | null,
    [pushedJson],
  );
  const prototomeConfig =
    localConfig && localConfig.basis === pushedConfig
      ? localConfig.config
      : (pushedConfig ?? initial.config ?? undefined);
  // Mode as reported by the instrument, so a switch made in its local GUI shows here.
  const mode: PrototomeMode = pushed.mode ?? initial.mode ?? "cutting";
  const otherMode: PrototomeMode = mode === "cutting" ? "facing" : "cutting";
  const axes = Object.keys(prototomeConfig?.axis_map ?? {});
  const visConfig = prototomeConfig
    ? buildVisConfig(axes, prototomeConfig, axisVariableMapping)
    : null;

  // prototome_state messages are [timestamp, state].
  const currentState = String(
    (prototomeState.data as unknown[] | null)?.[1] ?? "Paused",
  );

  const exposure = exposureOverride ?? asNumber(getExposure.data) ?? 0;
  const gain = gainOverride ?? asNumber(getGain.data) ?? 0;
  const exposureSpecs = {
    min: asNumber(getExposureMin.data) ?? 0,
    max: asNumber(getExposureMax.data) ?? 0,
    step: exposureStepOverride ?? asNumber(getExposureStep.data) ?? 0,
  };
  const gainSpecs = {
    min: asNumber(getGainMin.data) ?? 0,
    max: asNumber(getGainMax.data) ?? 0,
    step: gainStepOverride ?? asNumber(getGainStep.data) ?? 0,
  };

  const positions =
    (stagePositions.data as Record<string, number> | null) ?? {};
  const ranges = getAxisTravelRanges.data as
    | Record<string, number[]>
    | undefined;
  const hasAllPositions = axes.every((axis) => axis in positions);

  // Handlers
  // -------------------------------
  const onExposureChange = (value: number) => {
    setExposureOverride(value);
    setExposure.call({ value });
  };
  const onGainChange = (value: number) => {
    setGainOverride(value);
    setGain.call({ value });
  };

  return (
    <div
      style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}
    >
      <Group
        style={{ gap: "2rem", justifyContent: "center", width: "100%" }}
        align="center"
      >
        {/* State control */}
        <Stack align="stretch">
          <PrototomeConfigCard
            config={prototomeConfig}
            onConfigChange={(config) =>
              setLocalConfig({ config, basis: pushedConfig })
            }
            setPrototomeConfig={setPrototomeConfig}
          />
          <Card
            w="100%"
            shadow="sm"
            padding="lg"
            radius="md"
            withBorder
            style={{ maxWidth: "450px", margin: "auto" }}
          >
            <Stack>
              <Group>
                <Text size="sm">Current State:</Text>
                <Badge color="green" variant="light">
                  {currentState}
                </Badge>
              </Group>
              <Group>
                <Text size="sm">Current Mode:</Text>
                <Badge
                  color={mode === "cutting" ? "blue" : "red"}
                  variant="light"
                >
                  {mode}
                </Badge>
              </Group>
              <Stack>
                <Button
                  variant={mode === "cutting" ? "filled" : "outline"}
                  color={mode === "cutting" ? undefined : "red"}
                  onClick={() => setPrototomeMode.call({ value: otherMode })}
                >
                  Switch to {capitalize(otherMode)}
                </Button>
                <Button color="green" onClick={() => startCutting.call({})}>
                  Start {capitalize(mode)}
                </Button>
                <Button color="yellow" onClick={() => cutOne.call({})}>
                  Cut One
                </Button>
                <Button
                  color="orange"
                  onClick={() => stopCuttingSafely.call({})}
                >
                  Stop {capitalize(mode)} Safely
                </Button>
                <Button color="red" onClick={() => stopCuttingNow.call({})}>
                  Stop {capitalize(mode)} Now
                </Button>
              </Stack>
            </Stack>
          </Card>
        </Stack>

        <Stack align="stretch">
          {/* Camera */}
          <Card
            shadow="xs"
            padding="md"
            radius="md"
            withBorder
            className="bg-gray-50"
          >
            <Card.Section>
              {/* Dragging redraws the ROI chosen below; with none chosen it does nothing. */}
              <DrawableCamera
                video={
                  <video
                    ref={cameraVideoRef}
                    muted
                    autoPlay
                    playsInline
                    width={768}
                    height={576}
                    style={{ display: "block", border: "1px solid black" }}
                  />
                }
                rois={rois}
                selectedRoi={editedRoi}
                onRoiDrawn={redrawRoi}
              />
            </Card.Section>

            {roiNames.length > 0 && (
              <Group mt="sm" gap="xs">
                <Text size="xs">Edit ROI:</Text>
                <Select
                  size="xs"
                  placeholder="None (view only)"
                  value={editedRoi ?? null}
                  data={roiNames}
                  onChange={setSelectedRoi}
                  clearable
                />
                <Button
                  size="compact-xs"
                  disabled={!editedRoi}
                  onClick={() => editedRoi && cycleRoiColor(editedRoi)}
                >
                  Toggle Color
                </Button>
                {editedRoi && (
                  <Text size="xs" c="dimmed">
                    Drag on the image to redraw it.
                  </Text>
                )}
              </Group>
            )}
            {setRoi.error && (
              <Alert color="red" title="ROI was not saved" p="xs" mt="xs">
                {setRoi.error.message}
              </Alert>
            )}

            <Group mt="sm" mb="xs" gap="xs">
              <Button
                size="xs"
                variant="light"
                onClick={() => startLivestream.call({})}
              >
                Start
              </Button>
              <Button size="xs" onClick={() => stopLivestream.call({})}>
                Stop
              </Button>
            </Group>

            <Divider mb="sm" />

            <ControlRow
              label="Exposure"
              value={exposure}
              displayValue={String(exposure)}
              specs={exposureSpecs}
              onSliderChange={onExposureChange}
              onStepChange={setExposureStepOverride}
            />
            <Box mt="sm">
              <ControlRow
                label="Gain"
                value={gain}
                displayValue={gain.toFixed(2)}
                specs={gainSpecs}
                onSliderChange={onGainChange}
                onStepChange={setGainStepOverride}
              />
            </Box>
          </Card>

          {/* Stage positions */}
          {hasAllPositions && (
            <div>
              {axes.map((axis) => (
                <AxisCard
                  key={axis}
                  axis={axis}
                  range={ranges?.[axis]}
                  position={positions[axis]}
                  config={visConfig?.[axis]}
                  unit={unit}
                />
              ))}
            </div>
          )}
        </Stack>
      </Group>
    </div>
  );
};

// --------------------------------------------------------------------------------
//  Prototome config form
// --------------------------------------------------------------------------------

type PrototomeConfigCardProps = Pick<Resources, "setPrototomeConfig"> & {
  config: PrototomeConfig | undefined;
  onConfigChange: (config: PrototomeConfig) => void;
};

const PrototomeConfigCard = ({
  config,
  onConfigChange,
  setPrototomeConfig,
}: PrototomeConfigCardProps) => {
  // Effects
  // -------------------------------
  // revert blue edited fields when user presses enter on form
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") clearEditedFields();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Handlers
  // -------------------------------
  const handleChange = () => {
    const activeEl = document.activeElement as HTMLInputElement | null;
    activeEl?.classList.add("edited-field");
  };

  const loadConfig = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e: ProgressEvent<FileReader>) => {
      try {
        const result = e.target?.result;
        if (typeof result !== "string") return;
        const parsedData = JSON.parse(result);
        const loaded = parsedData?.prototome_config || parsedData;
        const validate =
          validator.ajv.compile<PrototomeConfig>(prototomeSchema);
        if (!validate(loaded)) throw new Error("Loaded json is not valid");
        onConfigChange(loaded);
      } catch (error) {
        console.error("Error parsing JSON:", error);
      }
    };
    reader.readAsText(file);
  };

  if (!config) return null;

  return (
    <Card
      shadow="xs"
      padding="md"
      radius="md"
      withBorder
      className="bg-gray-50"
    >
      <div className="prototome-config-form">
        <Title style={{ fontWeight: "bold", marginBottom: "0.5rem" }}>
          Prototome Config
        </Title>
        <Form
          uiSchema={uiPrototomeSchema}
          schema={prototomeSchema}
          validator={validator}
          formData={config}
          onChange={handleChange}
          onSubmit={(form) => {
            setPrototomeConfig.call({ value: form.formData });
            onConfigChange(form.formData);
            clearEditedFields();
          }}
        >
          <Button m="xs" type="submit">
            Submit
          </Button>
          <FileButton onChange={loadConfig} accept="json">
            {(props) => <Button {...props}>Load Config</Button>}
          </FileButton>
        </Form>
      </div>
    </Card>
  );
};

const clearEditedFields = () => {
  document
    .querySelectorAll(".edited-field")
    .forEach((el) => el.classList.remove("edited-field"));
};

// --------------------------------------------------------------------------------
//  Axis position card
// --------------------------------------------------------------------------------

type AxisCardProps = {
  axis: string;
  position: number;
  range: number[] | undefined;
  config: Record<string, unknown> | undefined;
  unit: string;
};

const AxisCard = ({ axis, position, range, config, unit }: AxisCardProps) => {
  const [min, max] = range ?? [0, 0];
  const color = getAxisColor(axis);
  return (
    <Card
      shadow="xs"
      padding="xl"
      radius="md"
      withBorder
      className="bg-gray-50"
    >
      <Badge
        size="lg"
        color={color}
        variant="filled"
        className="w-16 text-center"
        style={{ position: "absolute", top: 10, left: 10 }}
      >
        {axis.toUpperCase()}
      </Badge>
      <Slider
        color={color}
        value={parseFloat(position.toFixed(3))}
        min={min}
        max={max}
        labelAlwaysOn
        marks={[
          { value: min, label: `Min: ${min} ${unit}` },
          { value: max, label: `Max: ${max} ${unit}` },
          ...Object.entries(config ?? {}).map(([key, value]) => ({
            value: Number(value),
            label: `${key}: ${value}`,
          })),
        ]}
        mt="70px"
        mb="30px"
        ml="-20px"
        mr="20px"
        styles={{
          label: {
            top: "calc(100% + 10px)",
            transform: "translateX(-50%)",
            whiteSpace: "nowrap",
          },
          bar: { backgroundColor: "transparent" },
          mark: { backgroundColor: color },
          markLabel: {
            position: "absolute",
            transform: "rotate(-45deg)",
            transformOrigin: "bottom right",
            textAlign: "center",
            maxWidth: "55px",
            fontSize: 10,
            marginLeft: "0px",
            marginTop: "-60px",
          },
        }}
      />
    </Card>
  );
};
