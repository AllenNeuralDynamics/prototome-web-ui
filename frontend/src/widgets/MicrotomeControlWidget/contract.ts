import { z } from "zod";

const cameraGetParams = z.object({ key: z.unknown().optional() });
const cameraSetParams = z.object({
  key: z.unknown().optional(),
  value: z.unknown(),
});
const stateEventParams = z.object({ event: z.unknown().optional() });

export const MicrotomeControlWidgetContract = {
  type: "MicrotomeControlWidget",
  slots: {
    // Prototome config
    getPrototomeConfig: {
      params: z.object({ key: z.unknown().optional() }),
      results: z.unknown(),
      kind: "data",
    },
    setPrototomeConfig: {
      params: z.object({ value: z.record(z.string(), z.unknown()) }),
      results: z.unknown(),
      kind: "action",
    },
    // Sent periodically by the instrument, so edits in its local GUI show up here.
    prototomeConfigUpdates: { results: z.unknown(), kind: "channel" },
    // Switches between cutting and facing; value is the mode to switch to.
    // Only a microtome that reports a mode (approach_mode, in its config)
    // can switch; the others ignore the call, and get no switch here.
    setPrototomeMode: {
      params: z.object({ value: z.unknown() }),
      results: z.unknown(),
      kind: "action",
    },

    // State control
    // The microtome's own state, as [name, state], sent when it changes.
    microtomeState: { results: z.unknown(), kind: "channel" },
    // The same state, read once: it is only sent when it changes.
    getMicrotomeState: {
      params: z.object({}),
      results: z.unknown(),
      kind: "data",
    },
    startCutting: {
      params: stateEventParams,
      results: z.unknown(),
      kind: "action",
    },
    cutOne: {
      params: z.object({ n: z.unknown().optional() }),
      results: z.unknown(),
      kind: "action",
    },
    stopCuttingSafely: {
      params: stateEventParams,
      results: z.unknown(),
      kind: "action",
    },
    stopCuttingNow: {
      params: stateEventParams,
      results: z.unknown(),
      kind: "action",
    },
    // The microtome's encoder position, a number, as its own plot shows it:
    // the cutting axis on the Prototome, encoder counts on other microtomes.
    encoderPosition: { results: z.unknown(), kind: "channel" },

    // Camera
    cameraPrototome: { results: z.unknown(), kind: "video" },
    // ROIs of the camera's window: { name: fields }, then live changes
    // as [window, name, fields].
    getRois: {
      params: z.object({ window: z.string().nullable().optional() }),
      results: z.record(z.string(), z.record(z.string(), z.unknown())),
      kind: "data",
    },
    roiChanged: { results: z.unknown(), kind: "channel" },
    // Partial update of one ROI, in camera image pixels.
    setRoi: {
      params: z.object({
        roi_name: z.string(),
        roi: z.record(z.string(), z.unknown()).nullable().optional(),
      }),
      results: z.record(z.string(), z.unknown()),
      kind: "action",
    },
    startLivestream: {
      params: z.object({}),
      results: z.unknown(),
      kind: "action",
    },
    stopLivestream: {
      params: z.object({}),
      results: z.unknown(),
      kind: "action",
    },
    getExposure: {
      params: cameraGetParams,
      results: z.unknown(),
      kind: "data",
    },
    getExposureMax: {
      params: cameraGetParams,
      results: z.unknown(),
      kind: "data",
    },
    getExposureMin: {
      params: cameraGetParams,
      results: z.unknown(),
      kind: "data",
    },
    getExposureStep: {
      params: cameraGetParams,
      results: z.unknown(),
      kind: "data",
    },
    getGain: { params: cameraGetParams, results: z.unknown(), kind: "data" },
    getGainMax: { params: cameraGetParams, results: z.unknown(), kind: "data" },
    getGainMin: { params: cameraGetParams, results: z.unknown(), kind: "data" },
    getGainStep: {
      params: cameraGetParams,
      results: z.unknown(),
      kind: "data",
    },
    setExposure: {
      params: cameraSetParams,
      results: z.unknown(),
      kind: "action",
    },
    setGain: { params: cameraSetParams, results: z.unknown(), kind: "action" },
  },
} as const;
