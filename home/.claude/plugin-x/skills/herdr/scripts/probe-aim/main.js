// a plain block that logs where each left press landed, in the window's points: probe-window.ts's `aim` clicks it once
// and compares, so a run whose aim is off stops before its first real press
import { writeFile } from 'fs/promises';
import { View, div } from 'gpui-kit';
import { appHome, settings, theme } from 'herdr';

const LOG = `${appHome()}/data/probe-aim.jsonl`;

export default class ProbeAim extends View {
    render() {
        const t = theme();
        return div()
            .id('probe-aim')
            .size_full()
            .bg(t.muted)
            .on_mouse_down('left', (event) => {
                // herdr's positions are window px: points are px over its zoom
                const zoom = Number(settings().zoom) || 1;
                const line = JSON.stringify({
                    x: Math.round(event.position.x / zoom),
                    y: Math.round(event.position.y / zoom),
                });
                writeFile(LOG, `${line}\n`).catch(() => {});
            });
    }
}
