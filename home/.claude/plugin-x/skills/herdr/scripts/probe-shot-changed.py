# Whether a press drew a selection: the theme's selection colour in a box around the press, in a shot taken after the
# double or triple click and before the right press (the menu would cover it).
# usage: uv run -q --with pillow python -I probe-shot-changed.py <shot.png> <x> <y> <selection #rrggbb> [half-width]
# x and y are the press in the probe window's own points, as `probe-window.ts click` takes them; the shot is the window
# at 2 px a point; the selection colour is the theme's `selection` (graphite #394454, paper #cfdcf5). prints the count;
# «invalid» and exit 2 under 50 px: the press drew no selection there (it missed its words, or the list moved under
# it), so the run proves nothing either way
import sys

from PIL import Image

SCALE = 2
MIN_PX = 50
NEAR = 6


def main():
    shot, x, y, hexed = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4].lstrip("#")
    half = int(sys.argv[5]) if len(sys.argv) > 5 else 60
    want = tuple(int(hexed[i : i + 2], 16) for i in (0, 2, 4))
    im = Image.open(shot).convert("RGB")
    cx, cy = int(x * SCALE), int(y * SCALE)
    box = im.crop((max(cx - half * SCALE, 0), max(cy - 12 * SCALE, 0), min(cx + half * SCALE, im.width), min(cy + 12 * SCALE, im.height)))
    found = sum(1 for p in box.get_flattened_data() if all(abs(a - b) <= NEAR for a, b in zip(p, want)))
    print(f"{found} px of the selection colour around ({x:g}, {y:g})")
    if found < MIN_PX:
        print("invalid")
        sys.exit(2)


main()
