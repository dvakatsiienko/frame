// the probe's scratch home shares herdr-core with dima's window: its spaces, tabs and terminals are his (a probe's
// blind «Close tab» ended wing 1, 1 Dec, FRM-711). so a command, key or click that can close anything acts only on a
// tab this probe run made itself, named by the caller and matching what herdr reports; a focus read alone is no target

/** what this run made, kept in the probe home and emptied at each launch; dialogFor is the tab a guarded close asked about */
export type ProbeRun = { dialogFor: string | null; made: string[] };

const CLOSING =
    /^(tab\.close|pane\.close|overlay\.close|terminal\..+|[\w-]+\.close)$/;

const isMade = (run: ProbeRun, tab: string | null | undefined) =>
    Boolean(tab) && run.made.includes(tab as string);

/**
 * why a `herdr-app do` in the probe is refused, or null
 * @param targetTab the tab the command acts on: its id argument, the tab holding its pane or terminal, or the focused tab
 *   for a command that takes none, as herdr reports it now
 */
export function doRefusal(o: {
    command: string;
    args: Record<string, unknown>;
    expect: string | null;
    targetTab: string | null;
    run: ProbeRun;
}) {
    if (o.command === 'tab.select') {
        const id = typeof o.args.id === 'string' ? o.args.id : '';
        return isMade(o.run, id)
            ? null
            : `tab.select needs a tab this run made; «${id}» is not one (an empty lookup stops the run)`;
    }
    if (!CLOSING.test(o.command)) return null;
    if (!isMade(o.run, o.expect))
        return `${o.command} needs --expect <a tab this run made>; «${o.expect ?? ''}» is not one`;
    return o.targetTab === o.expect
        ? null
        : `${o.command} would act on tab «${o.targetTab ?? 'none'}», not the expected «${o.expect}»`;
}

/** why a real key is refused, or null: the probe must be in front and its focused tab the expected probe-made one */
export function keyRefusal(o: {
    isFront: boolean;
    focusedTab: string | null;
    expect: string | null;
    run: ProbeRun;
}) {
    if (!o.isFront)
        return 'the probe is not in front: the key would reach another window';
    if (!isMade(o.run, o.expect))
        return `a key needs --expect <a tab this run made>; «${o.expect ?? ''}» is not one`;
    return o.focusedTab === o.expect
        ? null
        : `the probe's focused tab is «${o.focusedTab ?? 'none'}», not the expected «${o.expect}»`;
}

/**
 * why a click is refused, or null: with a dialog open, only one a guarded close opened for a probe-made tab; with none,
 * only while the focused tab is probe-made
 */
export function clickRefusal(o: {
    overlayCount: number;
    focusedTab: string | null;
    run: ProbeRun;
}) {
    if (o.overlayCount > 0)
        return isMade(o.run, o.run.dialogFor)
            ? null
            : 'a dialog is open that no guarded close opened for a tab this run made: no click';
    return isMade(o.run, o.focusedTab)
        ? null
        : `the probe's focused tab «${o.focusedTab ?? 'none'}» is not one this run made: no click`;
}
