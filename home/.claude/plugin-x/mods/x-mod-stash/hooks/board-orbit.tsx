// 🪐 the board's orbit card: this session's open asks, the closed ones dim for a turn

import type { EngineInterface } from 'claude-code';

import type { BoardKit } from './board-kit.tsx';
import { isAllAsksMarkable } from './orbit.ts';
import { isShown, pinned } from './orbit-ask-kind.ts';
import { pressAllAsks } from './orbit-presses.ts';
import { drawn } from './tree.ts';

export function orbitCard($: EngineInterface, k: BoardKit) {
    const { Box, Text, Button, o, open, isFolded, foldJSX, cardProps, askJSX } =
        k;
    const orbitJSX = drawn('orbit', () => (
        <Box key='orbit' {...cardProps} marginTop={1} rowGap={0.5}>
            <Box flexDirection='row' justifyContent='space-between'>
                <Text bold>🪐 orbit</Text>
                <Box alignItems='center' flexDirection='row' gap={1}>
                    {open.some(isAllAsksMarkable) ? (
                        <Button
                            key='orbit:all'
                            onPress={() =>
                                void pressAllAsks(
                                    $,
                                    open.map(({ id, text }) => ({
                                        id,
                                        text,
                                    })),
                                )
                            }
                            plain>
                            ✅
                        </Button>
                    ) : null}
                    {foldJSX('orbit')}
                </Box>
            </Box>
            {/* an answered ask stays until its turn ends, so dima sees it go */}
            {isFolded('orbit')
                ? null
                : pinned(o.asks.filter(isShown)).map((a, i) => askJSX(a, i))}
        </Box>
    ));
    return orbitJSX;
}
