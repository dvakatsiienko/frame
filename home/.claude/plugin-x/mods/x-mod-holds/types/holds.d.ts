declare module 'claude-code' {
    interface PluginState {
        // passes: the files dima's tick let this session write past a hold; spent: the ticks it already opened a pass on
        'x-mod-holds': {
            passes: Record<string, { at: number; tick: string }>;
            spent: string[];
        };
        // read-only here: x-mod-stash's tick record, written by dima's press alone (its contract owns the shape)
        'x-mod-stash': {
            ticks: {
                id: string;
                text: string;
                targets: string[];
                at: number;
                pressedAt?: number;
            }[];
        };
    }
}
