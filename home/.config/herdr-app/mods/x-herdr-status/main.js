import { h_flex } from 'gpui-base';
import { View, div, svg } from 'gpui-kit';
import { focused, panes, props, setShared, spaces, theme } from 'herdr';

import { takeCommands } from './commands.js';
import { USAGE_CLOSED_AT } from './five-hour.js';
import { gitStatus, prsFor } from './git.js';
import { SIZE, sans } from './ui-type.js';
import { createUsageView } from './usage.js';

/** @typedef {import('./status-types.js').Context} Context */
/** @typedef {import('./status-types.js').AsyncContext} AsyncContext */
/** @typedef {import('./status-types.js').Theme} Theme */
/** @typedef {import('./status-types.js').ExecResult} ExecResult */
/** @typedef {import('./status-types.js').PaneInfo} PaneInfo */
/** @typedef {import('./status-types.js').SpaceInfo} SpaceInfo */
/** @typedef {import('./status-types.js').GitInfo} GitInfo */
/** @typedef {import('./status-types.js').Pr} Pr */
/** @typedef {import('./status-types.js').PrEntry} PrEntry */
/** @typedef {import('./status-types.js').UsageWindow} UsageWindow */
/** @typedef {import('./status-types.js').Usage} Usage */

// x-herdr-status: the status bar, a clone of Herdr's workspace-status (0.1.10); changes: no agents count (the agents
// list shows them; the "N sub-agents working" item went too, 2026-11-05: the chat's chips show them).
// MODULES.md names the module that owns each part.
// "PR #N" opens the PR of the bar's branch. The branch itself is read with git every 3 s (`readGit`): Herdr's own
// pane/space `branch` kept the old name after a `git switch` typed in the terminal (0.1.11).
// PRs: GitHub through gh, Azure DevOps through its REST API (azure-prs.ps1, git's stored credential).

export default class WorkspaceStatus extends View {
    /** @type {Usage | null} */
    usage = null;
    usageView = createUsageView({
        setUsage: (usage) => {
            this.usage = usage;
        },
        usage: () => this.usage,
    });
    /** @param {unknown} _props @param {Context} cx */
    init(_props, cx) {
        /** @type {Record<string, PrEntry>} */
        this.prs = {}; // "<folder>|<branch>" → { pr, error?, at }
        const p = props() ?? {};
        if (p.usage) {
            this.isUsagePopup = true;
            return this.usageView.initUsage(cx);
        }
        // x-herdr keys (FRM-577) land here: the status bar is always placed, while the chat sits behind the Terminal
        // view half the time, and herdr calls a command of a mod that is not drawn «unknown»
        cx.spawn(takeCommands);
        /** @type {Record<string, GitInfo | null>} */
        this.git = {}; // folder -> { branch, upstream, ahead, behind, dirty } | null (not a repo)
        cx.timer.every(3000, (cx) => {
            this.readGit(cx);
            this.lookup(cx);
        });
    }

    // the usage popup says when it goes, by Esc, a click elsewhere or the ⛽ pill, so the pill's next press opens it
    async close() {
        if (this.isUsagePopup) setShared(USAGE_CLOSED_AT, Date.now());
    }

    // The bar's folder, read with git. Only redraws when something changed.
    /** @param {Context} cx */
    readGit(cx) {
        const folder = this.folder;
        if (!folder || this.reading) return;
        this.reading = true;
        cx.spawn(async (cx) => {
            const info = await gitStatus(folder);
            this.reading = false;
            if (
                JSON.stringify(this.git[folder] ?? null) !==
                JSON.stringify(info)
            ) {
                this.git[folder] = info;
                cx.notify();
            }
        });
    }

    /** @param {Context} cx */
    lookup(cx) {
        const key = this.key;
        if (
            !key ||
            !((key.split('|')[0] ?? '') in this.git) ||
            this.busy ||
            Date.now() - (this.prs[key]?.at ?? 0) < 60000
        )
            return;
        this.busy = true;
        cx.spawn(async (cx) => {
            const [folder, branch] = /** @type {[string, string]} */ (
                key.split('|')
            );
            const got = /** @type {PrEntry} */ (
                (
                    await prsFor([
                        { branch, folder, oid: this.git[folder]?.oid },
                    ])
                )[key]
            );
            const changed =
                JSON.stringify(this.prs[key]?.pr ?? null) !==
                JSON.stringify(got.pr);
            this.prs[key] = { ...got, at: Date.now() };
            this.busy = false;
            if (changed) cx.notify();
        });
    }

    render() {
        return this.draw().font_family(sans());
    }

    draw() {
        const t = /** @type {Theme} */ (theme());
        // the plan usage popup, opened from the 5h pill on the fleet stats band
        if (props()?.usage) return this.usageView.usagePopup(t);
        const space = spaces().find((/** @type {SpaceInfo} */ s) => s.active);
        /** @param {string} icon @param {string} text */
        const label = (icon, text) =>
            h_flex()
                .gap(6)
                .items_center()
                .child(svg(`mods/workspace-chrome/${icon}.svg`).size(13))
                .child(text);
        const folder =
            space && !space.machine ? focused()?.cwd || space.folder : '';
        const f = focused();
        const gitDir = folder;
        this.folder = gitDir; // what readGit reads on its next tick
        const g = gitDir ? this.git[gitDir] : null;
        // git's own answer first; Herdr's until it has been read (or on another machine).
        const branch =
            g?.branch ||
            (f?.pane &&
                panes().find((/** @type {PaneInfo} */ p) => p.pane === f.pane)
                    ?.branch) ||
            space?.branch;
        this.key = gitDir && branch ? `${gitDir}|${branch}` : null;
        const pr = /** @type {Pr} */ (this.key ? this.prs[this.key]?.pr : null);
        const prState = pr
            ? pr.isDraft
                ? 'draft'
                : pr.state.toLowerCase()
            : '';
        return (
            h_flex()
                .size_full()
                .px(14)
                // T7: 8 px between the band's parts
                .gap(8)
                .items_center()
                // the band's left end: one rounded glass strip with fleet-stats beside it
                .bg(t.chrome)
                .rounded_l(12)
                // T7's 1 px white edge round the band, this block's three sides of it
                .border_l_1()
                .border_t_1()
                .border_b_1()
                .border_color(
                    /** @type {Record<string, any>} */ (t).panel_edge ??
                        t.chrome,
                )
                .text_size(SIZE.small)
                // T7 and T14: the band's words in the theme's dim, never muted
                .text_color(t.dim)
                // T7's wave and trout drawn in ink at 28 %, the band's left end
                .child(
                    svg('mods/x-herdr-status/band-wave.svg')
                        .flex_none()
                        .w(380)
                        .h(20)
                        .text_color(t.foreground)
                        .opacity(0.28),
                )
                // the PR link alone: the machine and the branch went (dima, 8 Dec 23:33)
                .when(Boolean(pr), (el) =>
                    el.child(
                        label('git-compare', `PR #${pr.number}`)
                            .id('open-pr')
                            .cursor_pointer()
                            .when(prState === 'merged', (s) =>
                                s.text_color(t.ansi5),
                            )
                            .when(prState === 'closed', (s) =>
                                s.text_color(t.dim),
                            )
                            .hover((s) => s.text_color(t.foreground))
                            .tooltip(`${pr.title} (${prState}) · open`)
                            .on_click((_e, cx) => cx.open_url(pr.url)),
                    ),
                )
                .child(div().flex_1())
        );
    }
}
