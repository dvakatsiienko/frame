// x-herdr-chat-header's rules, with no drawing in them: what the row shows for one thread, and what each press does.
// one row for both views: above the chat it shows the chat's thread, on a Terminal pane that pane

/** @typedef {'chat' | 'terminal'} View */
/** @typedef {'files' | 'changes'} Panel */
/** @typedef {'split-right' | 'split-down' | 'zoom' | 'close' | 'new-tab' | Panel | 'search' | 'settings'} ControlKind */
/** @typedef {ControlKind | 'switch'} PressKind */
/**
 * the fields of herdr's PaneInfo the row reads; a mod pane has no program, cwd or status
 * @typedef {{ pane: string, terminal: string | null, title: string, cwd?: string | null, status?: string | null,
 *   app?: string | null, zoomed: boolean, program?: { name: string, agent: boolean, shell: boolean } }} PaneLike
 */
/**
 * @typedef {{ view: View, pane: PaneLike | null, home: string, panels: string[], shownPanel: Panel | null,
 *   hasTabButtons: boolean, isFirstOfTab: boolean, isFindOpen: boolean, hasViews: boolean }} HeaderInput
 */
/** @typedef {{ kind: ControlKind, label: string, icon: string, isOn: boolean, isHoverOnly: boolean, hasText: boolean, keyAction?: string }} Control `keyAction`: the action whose key its hint names */
/** @typedef {{ name: string, place: string, status: 'blocked' | 'done' | null, controls: Control[], hasSwitch: boolean }} Header */
/**
 * one thing a press does: a herdr command, a popup to open, an ask to the chat on screen, or a pane's close, which the tab bar asks about
 * @typedef {{ run: [string, Record<string, unknown>] } | { overlay: { mod: string, kind: 'popup', width: number, height: number } } | { ask: 'find' | 'escape' } | { closePane: string }} Effect
 */
/** @typedef {{ pane: PaneLike | null, stack: string | undefined, other: string | undefined, shownPanel: Panel | null, isFindOpen: boolean }} PressInput */

const PANE_ICON = 'mods/pane';
const CHROME_ICON = 'mods/workspace-chrome';

/** @type {readonly { kind: Panel, label: string, icon: string }[]} */
const PANELS = [
    { icon: 'mods/files/file.svg', kind: 'files', label: 'files' },
    {
        icon: 'mods/x-herdr-chat-header/changes.svg',
        kind: 'changes',
        label: 'changes',
    },
];

/** an agent shows its thread's title, a shell its program (its title is a prompt), anything else its title @param {PaneLike} p */
function threadName(p) {
    if (p.program?.agent) return p.title || p.program.name;
    if (p.program?.shell) return p.program.name;
    return p.title || p.program?.name || 'shell';
}

/** a folder from home as ~ @param {string | null | undefined} cwd @param {string} home */
function homeRelative(cwd, home) {
    if (!cwd) return '';
    if (cwd === home) return '~';
    return cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
}

/** the folder after the name, unless the name already holds it as a word or a path inside it @param {string} name @param {string} folder */
const placeBeside = (name, folder) =>
    name
        .split(/\s+/)
        .some((word) => word === folder || word.startsWith(`${folder}/`))
        ? ''
        : folder;

/** @param {string | null | undefined} status @returns {Header['status']} */
const statusMark = (status) =>
    status === 'blocked' || status === 'done' ? status : null;

/**
 * @param {ControlKind} kind @param {string} label @param {string} icon
 * @param {Partial<Pick<Control, 'isOn' | 'isHoverOnly' | 'hasText' | 'keyAction'>>} [is]
 * @returns {Control}
 */
const control = (kind, label, icon, is = {}) => ({
    hasText: false,
    icon,
    isHoverOnly: false,
    isOn: false,
    kind,
    label,
    ...is,
});

/**
 * the row for one thread; above a chat with no thread yet only the tab's buttons and the way to Terminal, so the row
 * never strands him
 * @param {HeaderInput} at @returns {Header}
 */
export function headerOf(at) {
    const p = at.pane;
    const name = p ? threadName(p) : '';
    const isClaude = p?.app === 'claude-code';
    const isTerminal = at.view === 'terminal';
    /** @type {Control[]} */
    const controls = [];
    if (isTerminal && p) {
        const hover = { isHoverOnly: true };
        controls.push(
            control(
                'split-right',
                'split right',
                `${PANE_ICON}/split-right.svg`,
                hover,
            ),
            control(
                'split-down',
                'split down',
                `${PANE_ICON}/split-down.svg`,
                hover,
            ),
            p.zoomed
                ? control('zoom', 'unzoom', `${PANE_ICON}/unzoom.svg`, hover)
                : control('zoom', 'zoom', `${PANE_ICON}/zoom.svg`, hover),
            control('close', 'close pane', `${PANE_ICON}/close.svg`, hover),
        );
    }
    // a layout with no tab bar asks for its buttons here; a split tab draws them once, in its first pane
    if (at.hasTabButtons && (!isTerminal || at.isFirstOfTab)) {
        controls.push(control('new-tab', 'new tab', `${CHROME_ICON}/plus.svg`));
        for (const panel of PANELS)
            if (at.panels.includes(panel.kind))
                controls.push(
                    control(panel.kind, panel.label, panel.icon, {
                        hasText: true,
                        isOn: at.shownPanel === panel.kind,
                    }),
                );
    }
    if (!isTerminal)
        controls.push(
            control('search', 'search this chat', `${CHROME_ICON}/search.svg`, {
                isOn: at.isFindOpen,
                keyAction: 'x-herdr-status.find',
            }),
        );
    if (isClaude)
        controls.push(
            control(
                'settings',
                'chat settings',
                'mods/x-herdr-chat-header/sliders.svg',
            ),
        );
    return {
        controls,
        hasSwitch: at.hasViews && (isClaude || !isTerminal),
        name,
        place: p ? placeBeside(name, homeRelative(p.cwd, at.home)) : '',
        status: statusMark(p?.status),
    };
}

/** what a press runs, in order @param {PressKind} kind @param {PressInput} at @returns {Effect[]} */
export function pressOf(kind, at) {
    const pane = at.pane?.pane;
    if (!pane && isPaneKind(kind)) return [];
    switch (kind) {
        case 'split-right':
            return [{ run: ['pane.split', { direction: 'right', pane }] }];
        case 'split-down':
            return [{ run: ['pane.split', { direction: 'down', pane }] }];
        case 'zoom':
            return [{ run: ['pane.zoom', { pane }] }];
        case 'close':
            return pane ? [{ closePane: pane }] : [];
        // herdr's own new-tab menu, as its tab bar's + opens it
        case 'new-tab':
            return [
                {
                    overlay: {
                        height: 512,
                        kind: 'popup',
                        mod: 'new-menu',
                        width: 250,
                    },
                },
            ];
        case 'files':
        case 'changes':
            return at.shownPanel === kind
                ? [{ run: ['layout.hide', { id: 'panel' }] }]
                : [
                      {
                          run: [
                              'layout.select',
                              { child: kind, stack: 'panel-body' },
                          ],
                      },
                      { run: ['layout.show', { id: 'panel' }] },
                  ];
        case 'search':
            return [{ ask: at.isFindOpen ? 'escape' : 'find' }];
        case 'settings':
            // the chat's look (text size, font, tool calls, …), never x-herdr-settings
            return [
                {
                    overlay: {
                        // its rows exactly: 6 + the head's 39 + text size 32 + five switch rows of 44 + the colours' 32 + 6
                        height: 335,
                        kind: 'popup',
                        mod: 'x-herdr-chat-settings',
                        width: 360,
                    },
                },
            ];
        case 'switch':
            return [
                ...(at.pane?.terminal
                    ? [
                          /** @type {Effect} */ ({
                              run: [
                                  'pane.focus',
                                  { terminal: at.pane?.terminal },
                              ],
                          }),
                      ]
                    : []),
                ...(at.stack && at.other
                    ? [
                          /** @type {Effect} */ ({
                              run: [
                                  'layout.select',
                                  { child: at.other, stack: at.stack },
                              ],
                          }),
                      ]
                    : []),
            ];
        default:
            return /** @type {never} */ (kind);
    }
}

/**
 * the side panel shown now, read off the layout: the `panel` column visible and its `panel-body` stack's child
 * @param {unknown} tree @returns {Panel | null}
 */
export function shownPanelIn(tree) {
    const panel = findNode(tree, 'panel');
    const body = findNode(tree, 'panel-body');
    if (!panel || panel.hidden) return null;
    return PANELS.find((p) => p.kind === body?.active)?.kind ?? null;
}

/** @param {PressKind} kind */
const isPaneKind = (kind) =>
    kind === 'split-right' ||
    kind === 'split-down' ||
    kind === 'zoom' ||
    kind === 'close';

/** whether a stack with this id is in the layout @param {unknown} tree @param {string | undefined} id */
export const hasNode = (tree, id) => Boolean(id && findNode(tree, id));

/** @param {unknown} node @param {string} id @returns {{ id?: string, hidden?: boolean, active?: string } | null} */
function findNode(node, id) {
    const n =
        /** @type {{ id?: string, hidden?: boolean, active?: string, children?: unknown[] } | null} */ (
            node
        );
    if (!n || typeof n !== 'object') return null;
    if (n.id === id) return n;
    for (const child of n.children ?? []) {
        const found = findNode(child, id);
        if (found) return found;
    }
    return null;
}

/** herdr's side panels switched on in its settings (shared `workspace.panels`); both until he picks @param {unknown} stored */
export const panelsEnabled = (stored) =>
    Array.isArray(stored) ? stored.map(String) : PANELS.map((p) => p.kind);
