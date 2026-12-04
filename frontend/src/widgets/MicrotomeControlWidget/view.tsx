import type { ResourcesForContract } from "@/widgets/framework";
import { DrawableCamera } from "@/components/ui/DrawableCamera/DrawableCamera";
import { useCameraRois } from "@/hooks/use-camera-rois";
import { ControlRow } from "@/widgets/MicrotomeControlWidget/ControlRow";
import { EncoderPlot } from "@/widgets/MicrotomeControlWidget/EncoderPlot";
import "@/widgets/MicrotomeControlWidget/assets/rjsf-spacing.css";
import {
  prototomeSchema,
  uiPrototomeSchema,
} from "@/widgets/MicrotomeControlWidget/PrototomeConfigTypes";
import type { PrototomeConfig } from "@/types/prototomeConfig";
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
  Stack,
  Text,
  Title,
} from "@mantine/core";
import Form from "@rjsf/mantine";
import validator from "@rjsf/validator-ajv8";
import { useEffect, useMemo, useState } from "react";
import { MicrotomeControlWidgetContract } from "./contract";

type Resources = ResourcesForContract<typeof MicrotomeControlWidgetContract>;

export type MicrotomeControlWidgetProps = Resources & {
  instanceId: string;
};

// Backend schemas are untyped, so narrow here.
const asNumber = (value: unknown) =>
  typeof value === "number" ? value : undefined;

type PrototomeMode = "cutting" | "facing";

// The instrument reports its mode (approach_mode) and the number of sections
// cut so far (section_count) alongside the config. Split them off, because the
// config form rejects keys that are not in its schema. The same goes for
// axes_inversed and axis_settings, which only the Stages tab uses.
const splitReported = (
  reported: unknown,
): {
  config: PrototomeConfig | null;
  mode: PrototomeMode | undefined;
  sectionCount: number | undefined;
} => {
  if (!reported || typeof reported !== "object")
    return { config: null, mode: undefined, sectionCount: undefined };
  const {
    approach_mode: mode,
    section_count: sectionCount,
    ...config
  } = reported as Record<string, unknown>;
  delete config.axes_inversed;
  delete config.axis_settings;
  return {
    config: config as unknown as PrototomeConfig,
    mode: mode === "cutting" || mode === "facing" ? mode : undefined,
    sectionCount: asNumber(sectionCount),
  };
};

// A number as the readout shows it: at most three decimals, or a dash.
const readout = (value: number | undefined) =>
  value === undefined ? "–" : String(parseFloat(value.toFixed(3)));

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

// The state in a state message, [name, state], or else the state that was
// read when the page opened; null when there is neither.
const stateOf = (message: unknown, read: unknown): string | null => {
  if (Array.isArray(message) && typeof message[1] === "string")
    return message[1];
  return typeof read === "string" ? read : null;
};

export const MicrotomeControlWidgetView = ({
  getPrototomeConfig,
  setPrototomeConfig,
  prototomeConfigUpdates,
  setPrototomeMode,
  microtomeState,
  getMicrotomeState,
  startCutting,
  cutOne,
  stopCuttingSafely,
  stopCuttingNow,
  encoderPosition,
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
  // Mode as reported by the instrument, so a switch made in its local GUI
  // shows here. A microtome without modes reports none: it gets no mode
  // badge and no switch.
  const mode: PrototomeMode | null = pushed.mode ?? initial.mode ?? null;
  const otherMode: PrototomeMode = mode === "cutting" ? "facing" : "cutting";
  // What the start and stop buttons call the work.
  const work = capitalize(mode ?? "cutting");
  // The cut readout above the camera shows what the instrument reports, not
  // values that are edited in the form here but not submitted yet.
  const reportedConfig = pushedConfig ?? initial.config;
  const sectionCount = pushed.sectionCount ?? initial.sectionCount;

  // The state is only sent when it changes; until the first change after
  // this page was opened, the one-time read is shown.
  const currentState = stateOf(microtomeState.data, getMicrotomeState.data);
  // Read the state again each time this page is opened: a cached read can
  // be older than a change made since.
  useEffect(() => {
    getMicrotomeState.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
                <Badge color={currentState ? "green" : "gray"} variant="light">
                  {currentState ?? "Unknown"}
                </Badge>
              </Group>
              {mode && (
                <Group>
                  <Text size="sm">Current Mode:</Text>
                  <Badge
                    color={mode === "cutting" ? "blue" : "red"}
                    variant="light"
                  >
                    {mode}
                  </Badge>
                </Group>
              )}
              <Stack>
                {mode && (
                  <Button
                    variant={mode === "cutting" ? "filled" : "outline"}
                    color={mode === "cutting" ? undefined : "red"}
                    onClick={() => setPrototomeMode.call({ value: otherMode })}
                  >
                    Switch to {capitalize(otherMode)}
                  </Button>
                )}
                <Button color="green" onClick={() => startCutting.call({})}>
                  Start {work}
                </Button>
                <Button color="yellow" onClick={() => cutOne.call({})}>
                  Cut One
                </Button>
                <Button
                  color="orange"
                  onClick={() => stopCuttingSafely.call({})}
                >
                  Stop {work} Safely
                </Button>
                <Button color="red" onClick={() => stopCuttingNow.call({})}>
                  Stop {work} Now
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
            {/* Cut readout, large enough to read from across the room */}
            <Card.Section inheritPadding py="xs">
              <Group justify="space-around" wrap="nowrap">
                <CutReadout label="Sections cut" value={sectionCount} />
                <CutReadout
                  label="Cut speed"
                  value={asNumber(reportedConfig?.cut_speed)}
                  unit="mm/s"
                />
                <CutReadout
                  label="Thickness"
                  value={asNumber(reportedConfig?.section_thickness)}
                  unit="nm"
                />
              </Group>
            </Card.Section>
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

          {/* Encoder position over time, to follow the cut stroke */}
          <EncoderPlot
            value={asNumber(encoderPosition.data)}
            count={encoderPosition.count}
            cutTop={asNumber(prototomeConfig?.ep_cut_top)}
            cutBottom={asNumber(prototomeConfig?.ep_cut_bottom)}
          />
        </Stack>
      </Group>
    </div>
  );
};

// --------------------------------------------------------------------------------
//  Cut readout
// --------------------------------------------------------------------------------

type CutReadoutProps = {
  label: string;
  value: number | undefined;
  unit?: string;
};

const CutReadout = ({ label, value, unit }: CutReadoutProps) => (
  <Group gap="xs" align="baseline" wrap="nowrap">
    <Text size="md" c="dimmed">
      {label}
    </Text>
    <Text fz={36} fw={700} lh={1.1}>
      {readout(value)}
    </Text>
    {unit && <Text size="lg">{unit}</Text>}
  </Group>
);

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
