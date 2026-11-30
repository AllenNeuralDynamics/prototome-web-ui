import type {
  RoiBox,
  RoiRect,
} from "@/components/ui/DrawableCamera/DrawableCamera";
import { useEffect, useState } from "react";

/** ROI fields as the instrument reports them (left, top, width, height, color, ...). */
export type RoiFields = Record<string, unknown>;

// The parts of a `data` slot and a `channel` slot this hook needs.
type RoiSource = { data: unknown; refetch: () => void };
type RoiStream = { data: unknown };
// The part of an `action` slot bound to the ROI manager's set_roi.
type RoiSetter = {
  callAsync: (params: { roi_name: string; roi: RoiFields }) => Promise<unknown>;
};

const DEFAULT_COLOR = "rgb(128, 128, 128)";
// Colours offered by the colour toggle, as the backend's [r, g, b].
const PALETTE: Array<[number, number, number]> = [
  [46, 213, 115],
  [255, 107, 107],
  [84, 160, 255],
  [255, 159, 67],
  [165, 94, 234],
];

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

/**
 * The ROIs of one camera, kept in step with the instrument.
 *
 * @param getRois    `data` slot bound to the ROI manager's get_all_rois for
 *                   this camera's window: `{ name: fields }`.
 * @param roiChanged `channel` slot bound to the ROI manager's roiChanged
 *                   signal: `[window, name, fields]` on every change.
 * @param setRoi     optional `action` slot bound to the ROI manager's
 *                   set_roi. Without it the ROIs are display only.
 * @returns `rois` ready for DrawableCamera, `roiNames` in instrument order,
 *          `updateRoi` to change any fields of an ROI, `redrawRoi` to give
 *          it a new rectangle, and `cycleRoiColor` to give it the next
 *          palette colour.
 */
export function useCameraRois(
  getRois: RoiSource,
  roiChanged: RoiStream,
  setRoi?: RoiSetter,
) {
  // ROI changes received (or made here) since the last full fetch, by name.
  const [liveRois, setLiveRois] = useState<Record<string, RoiFields>>({});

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

  const patchRoi = (name: string, fields: RoiFields) =>
    setLiveRois((previous) => ({
      ...previous,
      [name]: { ...(previous[name] ?? {}), ...fields },
    }));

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
    patchRoi(name, fields);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roiChanged.data]);

  // Show the change at once, then send it to the instrument. The instrument
  // answers on the roiChanged stream; on failure, reload what it really has.
  const updateRoi = (name: string, fields: RoiFields) => {
    if (!setRoi) return;
    patchRoi(name, fields);
    setRoi.callAsync({ roi_name: name, roi: fields }).catch(() => {
      getRois.refetch();
    });
  };

  // A new rectangle for an ROI. An ROI with a threshold line gets the line
  // moved to the middle of the new box, as the instrument's own GUI does;
  // otherwise the old line could end up outside the box.
  const redrawRoi = (name: string, rect: RoiRect) => {
    const hasThreshold =
      typeof rois.find((r) => r.id === name)?.threshold === "number";
    updateRoi(name, {
      ...rect,
      ...(hasThreshold
        ? { threshold: Math.round(rect.top + rect.height / 2) }
        : {}),
    });
  };

  // Next palette colour; an ROI whose colour is not in the palette (set in
  // the instrument's GUI, say) starts at the first one.
  const cycleRoiColor = (name: string) => {
    const current = rois.find((r) => r.id === name)?.color;
    const index = PALETTE.findIndex((c) => `rgb(${c.join(", ")})` === current);
    updateRoi(name, { color: PALETTE[(index + 1) % PALETTE.length] });
  };

  return { rois, roiNames, updateRoi, redrawRoi, cycleRoiColor };
}
