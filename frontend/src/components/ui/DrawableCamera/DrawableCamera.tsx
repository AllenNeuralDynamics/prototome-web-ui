import { useEffect, useRef, useState, type ReactNode } from "react";

/** A rectangle in camera image pixels. */
export interface RoiRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One ROI to draw. All positions are in camera image pixels. */
export type RoiBox = RoiRect & {
  id: string;
  name: string;
  color: string; // any CSS color
  shape?: "rectangle" | "ellipse";
  threshold?: number | null; // image row of the threshold line
};

type DrawableCameraProps = {
  /** Must contain exactly one <video>; its frames define the image pixels. */
  video: ReactNode;
  rois: RoiBox[];
  selectedRoi?: string;
  /** Called when the user finishes dragging a new rectangle for the selected ROI. */
  onRoiDrawn: (id: string, rect: RoiRect) => void;
};

/**
 * Where the picture sits inside the container, in CSS pixels.
 * `object-fit: contain` letterboxes the picture inside the <video> box, so
 * the picture and the element do not share an origin or a size.
 */
type Geometry = {
  x: number; // left edge of the picture
  y: number; // top edge of the picture
  scale: number; // CSS pixels per image pixel
  imageWidth: number;
  imageHeight: number;
};

const measure = (video: HTMLVideoElement): Geometry | null => {
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
  // No frame has arrived yet, so the image size is unknown.
  if (!videoWidth || !videoHeight || !clientWidth || !clientHeight) return null;
  const scale = Math.min(clientWidth / videoWidth, clientHeight / videoHeight);
  return {
    x:
      video.offsetLeft +
      video.clientLeft +
      (clientWidth - videoWidth * scale) / 2,
    y:
      video.offsetTop +
      video.clientTop +
      (clientHeight - videoHeight * scale) / 2,
    scale,
    imageWidth: videoWidth,
    imageHeight: videoHeight,
  };
};

const sameGeometry = (a: Geometry | null, b: Geometry | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.scale === b.scale &&
    a.imageWidth === b.imageWidth &&
    a.imageHeight === b.imageHeight);

type Point = { x: number; y: number };
type Drag = { start: Point; end: Point };

const dragRect = (d: Drag): RoiRect => ({
  left: Math.min(d.start.x, d.end.x),
  top: Math.min(d.start.y, d.end.y),
  width: Math.abs(d.end.x - d.start.x) + 1,
  height: Math.abs(d.end.y - d.start.y) + 1,
});

// Image rectangle -> CSS box inside the container.
const toStyle = (rect: RoiRect, g: Geometry) => ({
  left: `${g.x + rect.left * g.scale}px`,
  top: `${g.y + rect.top * g.scale}px`,
  width: `${rect.width * g.scale}px`,
  height: `${rect.height * g.scale}px`,
});

export const DrawableCamera = ({
  video,
  rois,
  selectedRoi,
  onRoiDrawn,
}: DrawableCameraProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  // Corners of the rectangle being dragged, in image pixels.
  const [drag, setDrag] = useState<Drag | null>(null);

  const selected = rois.find((r) => r.id === selectedRoi);

  // Track the picture's position: it moves when the page is resized and when
  // the stream starts or changes resolution.
  useEffect(() => {
    const element = containerRef.current?.querySelector("video");
    if (!element) return;
    const update = () =>
      setGeometry((previous) => {
        const next = measure(element);
        return sameGeometry(previous, next) ? previous : next;
      });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("loadedmetadata", update);
    element.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      element.removeEventListener("loadedmetadata", update);
      element.removeEventListener("resize", update);
    };
  }, []);

  // Mouse position in image pixels, clamped to the picture.
  const toImagePoint = (
    e: React.MouseEvent<HTMLDivElement, MouseEvent>,
  ): Point | null => {
    if (!containerRef.current || !geometry) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const clamp = (value: number, max: number) =>
      Math.max(0, Math.min(Math.round(value), max));
    return {
      x: clamp(
        (e.clientX - rect.left - geometry.x) / geometry.scale,
        geometry.imageWidth - 1,
      ),
      y: clamp(
        (e.clientY - rect.top - geometry.y) / geometry.scale,
        geometry.imageHeight - 1,
      ),
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
    // Prevent dragging text/video elements by accident
    e.preventDefault();
    const point = toImagePoint(e);
    if (!point || !selected) return;
    setDrag({ start: point, end: point });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
    if (!drag) return;
    const point = toImagePoint(e);
    if (point) setDrag({ start: drag.start, end: point });
  };

  const finishDrag = (commit: boolean) => {
    if (!drag) return;
    setDrag(null);
    if (!commit || !selected || !geometry) return;
    const rect = dragRect(drag);
    // Only save an actual drag, not a tiny accidental click.
    if (rect.width * geometry.scale > 5 && rect.height * geometry.scale > 5) {
      onRoiDrawn(selected.id, rect);
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={() => finishDrag(true)}
      onMouseLeave={() => finishDrag(false)}
      style={{
        position: "relative",
        display: "block",
        width: "100%",
        cursor: geometry && selected ? "crosshair" : "default",
        userSelect: "none",
        overflow: "hidden",
      }}
    >
      {/* The Video Element */}
      {video}

      {/* Live Drawing Preview Box */}
      {geometry && drag && selected && (
        <div
          style={{
            position: "absolute",
            border: `2px dashed ${selected.color}`,
            backgroundColor: `color-mix(in srgb, ${selected.color} 20%, transparent)`,
            ...toStyle(dragRect(drag), geometry),
            pointerEvents: "none",
          }}
        />
      )}

      {geometry &&
        rois.map((box) => {
          // The selected ROI is replaced by the preview while it is redrawn.
          if (drag && box.id === selectedRoi) return null;
          const threshold =
            typeof box.threshold === "number" &&
            box.threshold >= box.top &&
            box.threshold <= box.top + box.height
              ? box.threshold
              : null;
          return (
            <div
              key={box.id}
              style={{
                position: "absolute",
                border: `2px solid ${box.color}`,
                borderRadius: box.shape === "ellipse" ? "50%" : 0,
                color: box.color,
                fontSize: 11,
                lineHeight: 1.2,
                textAlign: "center",
                ...toStyle(box, geometry),
                pointerEvents: "none",
              }}
            >
              {box.name}
              {threshold !== null && (
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: `${(threshold - box.top) * geometry.scale}px`,
                    borderTop: `1px dashed ${box.color}`,
                  }}
                />
              )}
            </div>
          );
        })}
    </div>
  );
};
