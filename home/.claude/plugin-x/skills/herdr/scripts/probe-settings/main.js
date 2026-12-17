// opens the chat's settings window (the spec mirrors _shared/chat-asks.js settingsOverlay; a kit mod imports nothing of ours) on one page in the probe window, so a script shoots it with no click: the page
// comes from the probe's shared store (`launch --shared`), `{"probe.settings.page": "<page id>"}`, general by default
import { View, div } from 'gpui-kit';
import { openOverlay, shared, theme } from 'herdr';

export default class ProbeSettings extends View {
    init(_props, cx) {
        cx.timer.after(0, () => {
            const page = String(shared('probe.settings.page') ?? 'general');
            openOverlay({
                frame: 'none',
                height: 0.92,
                key: 'x-herdr-settings',
                kind: 'window',
                mod: 'x-herdr-chat',
                props: { settingsWindow: page },
                width: 980,
            });
        });
    }

    render() {
        return div().id('probe-settings').size_full().bg(theme().background);
    }
}
