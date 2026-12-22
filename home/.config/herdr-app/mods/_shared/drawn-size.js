import { settings } from 'herdr';

/** a size herdr reports in window pixels, as the pixels a view draws in @param {number} size */
export const drawnSize = (size) => size / (Number(settings().zoom) || 1);
