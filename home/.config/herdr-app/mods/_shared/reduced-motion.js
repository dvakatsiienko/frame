// whether macOS's reduce motion is on

import { exec } from 'herdr';

export async function readReducedMotion() {
    const out = await exec('defaults', [
        'read',
        'com.apple.universalaccess',
        'reduceMotion',
    ]).catch(() => null);
    // no key is off
    return out?.code === 0 && out.stdout.trim() === '1';
}
