import { interpolateSlot } from './cube-layout.js';

const column = ({ x, z }) => `${x}/${z}`;

// Stock and winter share the same positive-side lattice. A capped column must
// end in a full stock cell, so fractional stock never collides with the cap.
export function supportedCapSlots(body, stock, candidateSlots, count) {
  if (!stock.slots || !count) return candidateSlots;
  const heights = new Map();
  for (let index = 0; index < stock.count; index++) {
    const slot = body[index];
    heights.set(column(slot), slot.y + 1);
  }
  if (stock.fraction > 0) heights.delete(column(body[stock.count]));
  if (!heights.size) {
    // A partial stock cell cannot support a full one. Use the free columns
    // within the same footprint and keep the stock cell's remainder intact.
    const occupied = body[stock.count];
    for (const slot of candidateSlots) if (column(slot) !== column(occupied)) heights.set(column(slot), 0);
    if (!heights.size) heights.set(column({ ...occupied, x: occupied.x + 1 }), 0);
  }
  const fullSupport = new Map(heights);

  const cap = [];
  for (const slot of candidateSlots) {
    const y = fullSupport.get(column(slot));
    if (y === undefined) continue;
    cap.push({ ...slot, y, base: heights.get(column(slot)) });
    fullSupport.set(column(slot), y + 1);
    if (cap.length === count) return cap;
  }
  // Narrow stock footprints can support further cap layers in the same columns.
  const columns = [...fullSupport.keys()];
  for (let index = 0; cap.length < count; index++) {
    const key = columns[index % columns.length];
    const [x, z] = key.split('/').map(Number);
    const y = fullSupport.get(key);
    cap.push({ x, y, z, base: heights.get(key) });
    fullSupport.set(key, y + 1);
  }
  return cap;
}

// The same cell index and fill follow the cap from its stock support to zero.
export function seasonalSlot(from, to, groundFrom, groundTo, layout, support) {
  const cap = interpolateSlot(from, to, layout);
  const base = ((from.base ?? 0) * (1 - layout) + (to.base ?? 0) * layout) * support;
  const slot = support === 1 ? cap : interpolateSlot(interpolateSlot(groundFrom, groundTo, layout), cap, support);
  slot.y -= base;
  return { slot, base };
}
