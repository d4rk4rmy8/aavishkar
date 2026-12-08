import test from 'node:test';
import assert from 'node:assert/strict';
import { HARDWARE, cellWindow, fitScale, scaleForZoom } from '../js/lib/geometry.js';
import { generate, validatePuzzle } from '../js/lib/generator.js';

test('board geometry matches the supplied grid6 frame', () => {
  assert.deepEqual(HARDWARE.plate, { width: 183, height: 203, cornerRadius: 6.5 });
  assert.equal(HARDWARE.grid.rows, 6);
  assert.equal(HARDWARE.grid.cols, 6);
  assert.equal(cellWindow(0, 0).width, 20.12);
  assert.ok(Math.abs(cellWindow(0, 1).x - cellWindow(0, 0).x - 24) < 1e-10);
});

test('calibrated physical scale is stable through browser zoom changes', () => {
  const baseline = 6;
  const physicalPixelsAtBaseline = baseline * 1.25;
  const zoomedCssScale = scaleForZoom(baseline, 1.25, 1.5, 1, 1);
  assert.equal(zoomedCssScale * 1.5, physicalPixelsAtBaseline);
  const pinchZoomCssScale = scaleForZoom(baseline, 1.25, 1.25, 1, 2);
  assert.equal(pinchZoomCssScale * 1.25 * 2, physicalPixelsAtBaseline);
  const initialFit = fitScale(800, 1280);
  assert.ok(Math.abs(initialFit * HARDWARE.plate.width - 776) < 1e-10);
  assert.ok(initialFit * HARDWARE.plate.height <= 1256);
});

test('browser generator produces a valid six-by-six puzzle', () => {
  const puzzle = generate(20261208);
  assert.equal(puzzle.cells.length, 36);
  assert.deepEqual(validatePuzzle(puzzle), []);
});
