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
    // The prototome config. Only axes_inversed and axis_settings are read
    // from it here.
    getPrototomeConfig: {
      params: z.object({ key: z.unknown().optional() }),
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
    homeAxis: {
      params: z.object({ logical_axis: z.string() }),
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
