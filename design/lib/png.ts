import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

// 8-bit, non-interlaced greyscale, RGB and RGBA pngs: what a browser or a window capture writes
export function decodePng(bytes: Uint8Array): Raster {
    if (SIGNATURE.some((byte, index) => bytes[index] !== byte))
        throw new Error('not a png');
    const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let header: Buffer | undefined;
    const parts: Buffer[] = [];
    for (let at = 8; at < view.length; ) {
        const length = view.readUInt32BE(at);
        const type = view.toString('ascii', at + 4, at + 8);
        const body = view.subarray(at + 8, at + 8 + length);
        if (type === 'IHDR') header = body;
        if (type === 'IDAT') parts.push(body);
        at += 12 + length;
    }
    if (!header) throw new Error('png has no header');
    const width = header.readUInt32BE(0);
    const height = header.readUInt32BE(4);
    const depth = header[8];
    const colour = header[9] ?? -1;
    const channels = CHANNELS[colour];
    if (depth !== 8 || channels === undefined || header[12] !== 0)
        throw new Error(
            `png type not read: ${depth}-bit, colour type ${colour}, interlace ${header[12]}`,
        );
    const raw = inflateSync(Buffer.concat(parts));
    const stride = width * channels;
    const rows = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        for (let x = 0; x < stride; x++) {
            const value = raw[y * (stride + 1) + 1 + x] ?? 0;
            const left =
                x >= channels ? (rows[y * stride + x - channels] ?? 0) : 0;
            const up = y > 0 ? (rows[(y - 1) * stride + x] ?? 0) : 0;
            const upLeft =
                x >= channels && y > 0
                    ? (rows[(y - 1) * stride + x - channels] ?? 0)
                    : 0;
            rows[y * stride + x] =
                (value + predictor(filter, left, up, upLeft)) & 255;
        }
    }
    const data = new Uint8Array(width * height * 4);
    for (let pixel = 0; pixel < width * height; pixel++) {
        const from = pixel * channels;
        const grey = colour === 0 || colour === 4;
        data[pixel * 4] = rows[from] ?? 0;
        data[pixel * 4 + 1] = rows[grey ? from : from + 1] ?? 0;
        data[pixel * 4 + 2] = rows[grey ? from : from + 2] ?? 0;
        data[pixel * 4 + 3] =
            colour === 6
                ? (rows[from + 3] ?? 255)
                : colour === 4
                  ? (rows[from + 1] ?? 255)
                  : 255;
    }
    return { data, height, width };
}

export function encodePng(raster: Raster): Uint8Array {
    const stride = raster.width * 4;
    const rows = Buffer.alloc((stride + 1) * raster.height);
    for (let y = 0; y < raster.height; y++)
        rows.set(
            raster.data.subarray(y * stride, (y + 1) * stride),
            y * (stride + 1) + 1,
        );
    const header = Buffer.alloc(13);
    header.writeUInt32BE(raster.width, 0);
    header.writeUInt32BE(raster.height, 4);
    header.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from(SIGNATURE),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

// the box is in device pixels and must lie inside the image
export function cropRaster(raster: Raster, box: PixelBox): Raster {
    if (
        box.x < 0 ||
        box.y < 0 ||
        box.width < 1 ||
        box.height < 1 ||
        box.x + box.width > raster.width ||
        box.y + box.height > raster.height
    )
        throw new Error(
            `the box ${box.width}×${box.height} at ${box.x},${box.y} lies outside the ${raster.width}×${raster.height} image`,
        );
    const data = new Uint8Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++)
        data.set(
            raster.data.subarray(
                ((box.y + y) * raster.width + box.x) * 4,
                ((box.y + y) * raster.width + box.x + box.width) * 4,
            ),
            y * box.width * 4,
        );
    return { data, height: box.height, width: box.width };
}

// every pixel becomes a factor × factor block, no blur
export function zoomRaster(raster: Raster, factor: number): Raster {
    const width = raster.width * factor;
    const data = new Uint8Array(width * raster.height * factor * 4);
    for (let y = 0; y < raster.height * factor; y++)
        for (let x = 0; x < width; x++)
            data.set(
                raster.data.subarray(
                    (Math.floor(y / factor) * raster.width +
                        Math.floor(x / factor)) *
                        4,
                    (Math.floor(y / factor) * raster.width +
                        Math.floor(x / factor)) *
                        4 +
                        4,
                ),
                (y * width + x) * 4,
            );
    return { data, height: raster.height * factor, width };
}

// the panels side by side on a magenta ground, top aligned
export function sideBySide(panels: Raster[], gap: number): Raster {
    const height = Math.max(...panels.map((panel) => panel.height));
    const width =
        panels.reduce((sum, panel) => sum + panel.width, 0) +
        gap * (panels.length - 1);
    const data = new Uint8Array(width * height * 4);
    for (let pixel = 0; pixel < width * height; pixel++)
        data.set([255, 0, 255, 255], pixel * 4);
    let left = 0;
    for (const panel of panels) {
        for (let y = 0; y < panel.height; y++)
            data.set(
                panel.data.subarray(
                    y * panel.width * 4,
                    (y + 1) * panel.width * 4,
                ),
                (y * width + left) * 4,
            );
        left += panel.width + gap;
    }
    return { data, height, width };
}

function predictor(
    filter: number | undefined,
    left: number,
    up: number,
    upLeft: number,
) {
    if (filter === 1) return left;
    if (filter === 2) return up;
    if (filter === 3) return (left + up) >> 1;
    if (filter === 4) {
        const estimate = left + up - upLeft;
        const toLeft = Math.abs(estimate - left);
        const toUp = Math.abs(estimate - up);
        const toUpLeft = Math.abs(estimate - upLeft);
        if (toLeft <= toUp && toLeft <= toUpLeft) return left;
        return toUp <= toUpLeft ? up : upLeft;
    }
    return 0;
}

function chunk(type: string, data: Buffer): Buffer {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
}

/* Types */

export interface Raster {
    data: Uint8Array;
    height: number;
    width: number;
}
export interface PixelBox {
    height: number;
    width: number;
    x: number;
    y: number;
}
