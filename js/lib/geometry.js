/* Hardware geometry, measured directly from grid6_frame.stl.
 *
 * STL bounding box: X -3.5..179.5, Y -3.5..199.5, Z 0..5.478396 mm.
 * We translate that into plate-local millimetres with (0,0) at the
 * top-left corner of the printed plate, so all UI numbers below can be
 * used verbatim with a px-per-mm scale.
 *
 * Measured from the mesh (8 px/mm silhouette raster + z-buffer):
 *   plate            183.00 x 203.00 x 5.478396 mm
 *   6x6 windows      20.12 mm square, 24.00 mm pitch
 *   first centre     (31.44, 51.44) mm
 *   button row       y = 25.94 mm
 *     clue           circle Ø25.12 at x = 47.44
 *     check          square 25.12 at x = 91.44
 *     deselect       rounded 36.12 x 25.12 at x = 135.44
 *   screw holes      4x Ø3.12 at (11.44, 11.44) and mirrored
 *
 * Keep this file as the single source of truth for layout. The app renders
 * only inside these apertures; with the print over the tablet, everything
 * else is hidden by the frame, exactly like the physical product.
 */

export const GRID = 6;

export const HARDWARE = Object.freeze({
  plate: { width: 183, height: 203, cornerRadius: 6.5 },
  grid: {
    rows: GRID,
    cols: GRID,
    pitch: 24,
    window: 20.12,
    firstCenterX: 31.44,
    firstCenterY: 51.44,
  },
  buttons: Object.freeze([
    Object.freeze({
      id: 'clue',
      shape: 'circle',
      cx: 47.44,
      cy: 25.94,
      width: 25.12,
      height: 25.12,
      label: 'MIC',
      aria: 'Microphone and clue. Hold to speak the complete answer for the selected clue, or a cell coordinate. Tap to hear the clue again.',
    }),
    Object.freeze({
      id: 'check',
      shape: 'square',
      cx: 91.44,
      cy: 25.94,
      width: 25.12,
      height: 25.12,
      label: 'CHECK',
      aria: 'Check. Announces how many letters are correct, wrong or empty.',
    }),
    Object.freeze({
      id: 'deselect',
      shape: 'rounded',
      cx: 135.44,
      cy: 25.94,
      width: 36.12,
      height: 25.12,
      radius: 8,
      label: 'DESELECT',
      aria: 'Deselect. Clears the highlighted cell.',
    }),
  ]),
  screws: Object.freeze([
    Object.freeze({ cx: 11.44, cy: 11.44 }),
    Object.freeze({ cx: 171.44, cy: 11.44 }),
    Object.freeze({ cx: 11.44, cy: 191.44 }),
    Object.freeze({ cx: 171.44, cy: 191.44 }),
  ]),
});

export function cellCenter(row, col) {
  return {
    x: HARDWARE.grid.firstCenterX + col * HARDWARE.grid.pitch,
    y: HARDWARE.grid.firstCenterY + row * HARDWARE.grid.pitch,
  };
}

export function cellWindow(row, col) {
  const { x, y } = cellCenter(row, col);
  const half = HARDWARE.grid.window / 2;
  return { x: x - half, y: y - half, width: HARDWARE.grid.window, height: HARDWARE.grid.window };
}

export function buttonRect(button) {
  return {
    x: button.cx - button.width / 2,
    y: button.cy - button.height / 2,
    width: button.width,
    height: button.height,
  };
}

/* 100 mm calibration bar, used by the setup screen. The operator holds a
   ruler against the glass and changes the scale until this bar is 100 mm. */
export const CALIBRATION_BAR_MM = 100;

/* Default scale that fits the whole plate on screen, leaving a margin.
   `vw`/`vh` are CSS pixels. */
export function fitScale(vw, vh, margin = 12) {
  const sx = (vw - margin * 2) / HARDWARE.plate.width;
  const sy = (vh - margin * 2) / HARDWARE.plate.height;
  return Math.max(1, Math.min(sx, sy));
}

export function scaleForZoom(pxPerMm, baseDpr, currentDpr, baseViewportScale, currentViewportScale) {
  const valid = (value) => Number.isFinite(value) && value > 0;
  const dprRatio = valid(baseDpr) && valid(currentDpr) ? baseDpr / currentDpr : 1;
  const viewportRatio = valid(baseViewportScale) && valid(currentViewportScale)
    ? baseViewportScale / currentViewportScale
    : 1;
  return pxPerMm * dprRatio * viewportRatio;
}

/* Cells are addressed as A1..F6. Kept in one place so voice, UI and tests
   agree on the convention. */
export function coordName(row, col) {
  return String.fromCharCode(65 + row) + (col + 1);
}

export function parseCoordName(text) {
  const m = /^([A-Fa-f])\s*([1-6])$/.exec(String(text).trim());
  if (!m) return null;
  return { row: m[1].toUpperCase().charCodeAt(0) - 65, col: Number(m[2]) - 1 };
}
