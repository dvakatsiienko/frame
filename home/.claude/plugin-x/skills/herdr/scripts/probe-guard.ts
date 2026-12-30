// the probe's scratch home shares herdr-core with dima's window: its spaces, tabs and terminals are his (a probe's
// blind «Close tab» ended wing 1, 1 Dec, FRM-711). so the kit passes only the commands named below, each acting on a
// tab this run made, named by the caller and matching what herdr reports; every other command is refused

/**
 * what this run made, kept in the probe home and emptied at each launch; dialogFor is the tab a guarded close asked
 * about, inputAt when the kit last sent a key or click (epoch ms), layouts the names of the layouts the launch planted
 */
export type ProbeRun = {
  dialogFor:  string | null;
  /** ⌘P opened the tab picker, which lists his tabs: only Esc goes to it */
  isPicking?: boolean;
  inputAt?:   number;
  layouts?:   string[];
  made:       string[];
  /** the terminals this run's tabs run in, each with its tab */
  terminals?: { tab: string; terminal: string }[];
};

/** how long his hands must have been still before the kit sends a key or click */
export const AWAY_SECONDS = 30;

/**
 * why a key or click is refused while he may be at the machine, or null. the kit's own input resets the HID idle time,
 * so an idle shorter than AWAY_SECONDS still passes when it matches the time since the kit's last input
 * @param hid seconds since the last HID input @param sinceKit seconds since the kit's last key or click, null for none
 */
export function awayRefusal(o: { hid: number; sinceKit: number | null }) {
  if (o.hid >= AWAY_SECONDS) return null;
  if (o.sinceKit !== null && o.sinceKit - o.hid <= 1.5) return null;

  return `his hands moved ${ o.hid.toFixed(1) } s ago: no key or click until he is away`;
}

/**
 * why a hover that just rested is no longer the kit's alone, or null: nothing but the kit's own move may have reset the
 * HID idle time, so an idle shorter than the rest is his hand
 * @param hid seconds since the last HID input @param sinceMove seconds since the kit's move ended
 */
export const restRefusal = (o: { hid: number; sinceMove: number }) =>
  o.hid < o.sinceMove - 0.3
    ? `his hands moved ${ o.hid.toFixed(1) } s ago, while the pointer rested: his pointer is left where it is`
    : null;

/** the blocks a drag may move things in: any other may hold a tab or a thread, and the probe's core is his */
const DRAG_MODS = /^(x-herdr-playground|probe-[a-z-]+)$/;

/** why a drag is refused on the shown layout, or null @param layout the planted layout's parsed file, null for none */
export function dragRefusal(layout: unknown) {
  const mods: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if ('type' in node && node.type === 'block') {
      const content = 'content' in node ? node.content : null;
      const mod =
        content && typeof content === 'object' && 'mod' in content
          ? content.mod
          : null;
      mods.push(typeof mod === 'string' ? mod : 'a block with no mod');
    }

    for (const child of Object.values(node)) walk(child);
  };
  walk(layout);
  const other = mods.find((mod) => !DRAG_MODS.test(mod));
  if (!mods.length) return 'the shown layout is not one this run planted';

  return other
    ? `the shown layout holds ${ other }: a drag there can move his own tabs`
    : null;
}

/**
 * the blocks a click may land in: each draws only the focused tab or the kit's own part. any other lists or acts on
 * every tab and thread (pills, the antenna, glide, the status band), and the probe's core is his: a click on a drawn
 * pill's × closed nothing of the kit's but nearly his clio tab (15 Dec). orbit and phases draw his real asks from
 * ~/.claude/shelf, which the probe shares, and a tick there writes his press file
 */
const CLICK_MODS =
  /^(pane|x-herdr-chat|x-herdr-chat-header|x-herdr-chat-settings|x-herdr-terminal-header|x-herdr-terminal-menu|x-herdr-playground|probe-[a-z-]+|repro-[a-z-]+)$/;

/**
 * why a click at a point is refused for the block under it, or null
 * @param block the innermost block there, as `window-map.py --block-at` prints it, null for none
 * @param tabs the tabs herdr lists now, `herdr-app ls`'s spaces' tabs, his among them
 */
export function targetRefusal(o: {
  at:    { x: number; y: number };
  block: { id: string; mod: string | null } | null;
  run:   ProbeRun;
  tabs:  { id: string; name: string }[];
}) {
  if (o.block?.mod && CLICK_MODS.test(o.block.mod)) return null;
  const his = o.tabs
    .filter((tab) => !o.run.made.includes(tab.id))
    .map((tab) => `«${ tab.name }»`);
  const where = o.block
    ? `block «${ o.block.id }» (${ o.block.mod ?? 'no mod' })`
    : 'no block of the shown layout';

  return `(${ o.at.x }, ${ o.at.y }) lands on ${ where }, outside the tabs this run made: it may reach his ${ his.join(', ') || 'tabs' }: no click`;
}

/**
 * the commands the kit passes, where each acts (`none` makes a new tab, `id` the tab named by its id argument, `focus`
 * the focused tab, `layout` the probe home's own shown layout) and the arguments it may carry: an argument that names a pane, overlay or space would aim it past
 * its tab. anything unlisted (a rename, settle, move, resize, a layout or app command) is refused
 */
const ALLOWED = {
  'layout.switch':               { acts: 'layout', args: [ 'name' ] },
  'overlay.close':               { acts: 'focus', args: [] },
  'pane.split':                  { acts: 'focus', args: [ 'argv', 'direction' ] },
  'tab.close':                   { acts: 'id', args: [ 'id' ] },
  'tab.new':                     { acts: 'none', args: [ 'argv', 'focus', 'name' ] },
  'tab.select':                  { acts: 'id', args: [ 'id' ] },
  'x-herdr-tab-pills.close':     { acts: 'focus', args: [] },
  'x-herdr-tab-pills.closepane': { acts: 'focus', args: [] },
} as const satisfies Record<
  string,
  { acts: 'focus' | 'id' | 'layout' | 'none'; args: readonly string[] }
>;

const isMade = (run: ProbeRun, tab: string | null | undefined) =>
  Boolean(tab) && run.made.includes(tab as string);

/** why a `herdr-app do` in the probe is refused, or null @param focusedTab the probe's focused tab, as herdr reports it now */
export function doRefusal(o: {
  command:    string;
  args:       Record<string, unknown>;
  expect:     string | null;
  focusedTab: string | null;
  run:        ProbeRun;
}) {
  if (!Object.hasOwn(ALLOWED, o.command))
    return `${ o.command } is not one the probe kit passes: its core is his`;
  const { acts, args } = ALLOWED[ o.command as keyof typeof ALLOWED ];
  const stray = Object.keys(o.args).filter(
    (name) => !(args as readonly string[]).includes(name),
  );
  if (stray.length > 0)
    return `${ o.command } takes no ${ stray.join(', ') } in the probe: it could aim past the tab`;
  if (acts === 'none') return null;
  if (acts === 'layout')
    return o.run.layouts?.includes(String(o.args.name))
      ? null
      : `layout.switch goes only between the layouts this launch planted (${ o.run.layouts?.join(', ') ?? 'none' }), not «${ o.args.name ?? 'the next one' }»`;
  if (!isMade(o.run, o.expect))
    return `${ o.command } needs --expect <a tab this run made>; «${ o.expect ?? '' }» is not one (an empty lookup stops the run)`;
  const target =
    acts === 'id'
      ? typeof o.args.id === 'string'
        ? o.args.id
        : null
      : o.focusedTab;

  return target === o.expect
    ? null
    : `${ o.command } would act on tab «${ target ?? 'none' }», not the expected «${ o.expect }»`;
}

/** why a real key is refused, or null: the probe must be in front and its focused tab the expected probe-made one */
export function keyRefusal(o: {
  isFront:    boolean;
  focusedTab: string | null;
  expect:     string | null;
  /** the key's name, null for typed text */
  key:        string | null;
  run:        ProbeRun;
}) {
  if (o.run.isPicking && o.key !== 'escape')
    return 'the tab picker is open and lists his tabs: only escape goes to it';
  if (!o.isFront)
    return 'the probe is not in front: the key would reach another window';
  if (!isMade(o.run, o.expect))
    return `a key needs --expect <a tab this run made>; «${ o.expect ?? '' }» is not one`;

  return o.focusedTab === o.expect
    ? null
    : `the probe's focused tab is «${ o.focusedTab ?? 'none' }», not the expected «${ o.expect }»`;
}

/**
 * why a click is refused, or null: with a dialog open, only one a guarded close opened for a probe-made tab, while the
 * focus still sits on that tab (a focus that moved before the press may have handed the dialog his tab); with none,
 * only while the focused tab is probe-made
 */
export function clickRefusal(o: {
  overlayCount: number;
  focusedTab:   string | null;
  run:          ProbeRun;
}) {
  if (o.overlayCount > 0) {
    if (!isMade(o.run, o.run.dialogFor))
      return 'a dialog is open that no guarded close opened for a tab this run made: no click';

    return o.focusedTab === o.run.dialogFor
      ? null
      : `the focus moved to «${ o.focusedTab ?? 'none' }» since the close asked about «${ o.run.dialogFor }»: no click`;
  }

  return isMade(o.run, o.focusedTab)
    ? null
    : `the probe's focused tab «${ o.focusedTab ?? 'none' }» is not one this run made: no click`;
}
