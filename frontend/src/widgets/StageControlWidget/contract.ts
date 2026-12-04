import { z } from "zod";

export const StageControlWidgetContract = {
  type: "StageControlWidget",
  slots: {
    stagePositions: { results: z.unknown(), kind: "channel" },
    // The current speed of every axis, sent a few times a second, so a
    // change made anywhere else shows up here.
    axisVelocities: { results: z.unknown(), kind: "channel" },
    // The same speeds, read once so there is a value before the first push.
    getAxisVelocities: {
      params: z.object({}),
      results: z.unknown(),
      kind: "data",
    },
    // The prototome config. Read from it here: axes_inversed, axis_settings
    // and the set points marked on the axis bars.
    getPrototomeConfig: {
      params: z.object({ key: z.unknown().optional() }),
      results: z.unknown(),
      kind: "data",
    },
    // The same config, sent periodically by the instrument, so a limit or
    // set point changed there shows up here.
    prototomeConfigUpdates: { results: z.unknown(), kind: "channel" },
    // The state of the Prototome's cut cycle, as [name, state], sent when
    // it changes.
    prototomeState: { results: z.unknown(), kind: "channel" },
    // The same state, read once: it is only sent when it changes.
    getPrototomeState: {
      params: z.object({}),
      results: z.unknown(),
      kind: "data",
    },
    getAxisTravelRanges: {
      params: z.object({}),
      results: z.unknown(),
      kind: "data",
    },
    getAxisMaxVelocity: {
      params: z.object({ logical_axis: z.string() }),
      results: z.unknown(),
      kind: "action",
    },
    setAxisPosition: {
      params: z.object({ logical_axis: z.string(), position: z.number() }),
      results: z.unknown(),
      kind: "action",
    },
    // Moves by a distance from wherever the stage is now.
    moveAxisRelative: {
      params: z.object({ logical_axis: z.string(), distance: z.number() }),
      results: z.unknown(),
      kind: "action",
    },
    setAxisMaxVelocity: {
      params: z.object({
        logical_axis: z.string(),
        speed: z.number(),
        unit: z.string().optional(),
      }),
      results: z.unknown(),
      kind: "action",
    },
    // Sets the soft limits of an axis: the range its "go to" buttons use,
    // here and at the instrument. Only an axis whose axis_settings has a
    // travel_range accepts it.
    setAxisTravelRange: {
      params: z.object({
        logical_axis: z.string(),
        lower: z.number(),
        upper: z.number(),
      }),
      results: z.unknown(),
      kind: "action",
    },
    stopAxis: {
      params: z.object({ logical_axis: z.string() }),
      results: z.unknown(),
      kind: "action",
    },
  },
} as const;
