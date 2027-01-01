import { homedir } from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import { verdict } from './uxhunter-blind.ts';

const shots = '/tmp/fe/shots';
const bash = (command: string) => verdict('Bash', { command }, shots);

describe('uxhunter-blind', () => {
    test('lets a plain agent-browser call on the local build through', () => {
        expect(bash('agent-browser open http://localhost:7373/')).toBeUndefined();
        expect(bash('agent-browser click @e3')).toBeUndefined();
    });

    test.each([
        ['cat src/App.tsx', 'only agent-browser, cua.sh or the x cli'],
        ['agent-browser open file:///Users/dima/x.html', 'source'],
        ['agent-browser open view-source:http://localhost:7373/', 'source'],
        ['agent-browser open http://localhost:7373/src/main.tsx', 'source'],
        ['agent-browser open http://localhost:7373/assets/index.js.map', 'source'],
        ['agent-browser open FILE://localhost/x', 'source'],
        ['agent-browser open VIEW-SOURCE:http://localhost:3000/', 'source'],
        ['agent-browser eval document.body.innerHTML', 'eval'],
        ['agent-browser open https://github.com/a/b', 'local build'],
        ['agent-browser snapshot; cat src/a.ts', 'chaining'],
    ])('refuses %s', (command, why) => {
        expect(bash(command)).toContain(why);
    });

    test('touches only the mac window it was given, silently', () => {
        const app = { pid: 7, window_id: 9 };
        const cua = (rest: string, given: typeof app | undefined = app) =>
            verdict('Bash', { command: `/p/scripts/cua.sh ${rest}` }, shots, given);
        const mine = '{"pid":7,"window_id":9}';
        expect(cua(`get_window_state '${mine}' --screenshot-out-file ${shots}/r/1.png`)).toBeUndefined();
        expect(cua(`click '{"pid":7,"window_id":9,"element_token":"s1:4"}'`)).toBeUndefined();
        expect(verdict('Bash', { command: `/p/cua.sh click '${mine}'` }, shots)).toContain('no mac app');
        expect(cua(`click '{"pid":8,"window_id":9}'`)).toContain('only the window');
        expect(cua(`click '{"pid":7}'`)).toContain('only the window');
        expect(cua(`kill_app '${mine}'`)).toContain('no kill_app');
        expect(cua(`click '{"pid":7,"window_id":9,"delivery_mode":"foreground"}'`)).toContain('no «delivery_mode»');
        expect(cua(`click '{"pid":7,"window_id":9,"scope":"desktop"}'`)).toContain('no «scope»');
        expect(cua(`get_window_state '${mine}' --screenshot-out-file /Users/dima/a.png`)).toContain('shots only under');
        expect(cua(`get_window_state '{"pid":7,"window_id":9,"screenshot_out_file":"/a.png"}'`)).toContain('no «screenshot_out_file»');
        expect(cua(`click '{"pid":7,"window_id":9,"debug_image_out":"/a.png"}'`)).toContain('no «debug_image_out»');
        expect(cua(`press_key '{"pid":7,"window_id":9,"key":"o","modifiers":["cmd"]}'`)).toContain('plain keys');
        expect(cua(`press_key '{"pid":7,"window_id":9,"key":"tab","modifiers":["shift"]}'`)).toBeUndefined();
        expect(
            verdict('Bash', { command: `/p/cua.sh get_window_state '${mine}' --screenshot-out-file ~/fe/1.png` }, path.join(homedir(), 'fe'), app),
        ).toBeUndefined();
    });

    test('reads the x cli through its help only', () => {
        expect(bash('x')).toBeUndefined();
        expect(bash('x lane')).toBeUndefined();
        expect(bash('x schema linear')).toBeUndefined();
        expect(bash('x lane push --help')).toBeUndefined();
        expect(bash('x lane push')).toContain('--help');
        expect(bash('x linear set FRM-1 --state Done')).toContain('--help');
    });

    test('reads only its own shots', () => {
        expect(verdict('Read', { file_path: '/tmp/fe/shots/1.png' }, shots)).toBeUndefined();
        expect(verdict('Read', { file_path: '/tmp/fe/shots/../app/src/a.ts' }, shots)).toContain('screenshots');
        expect(verdict('Read', { file_path: '/Users/dima/projects/bytes/apps/chords/src/App.tsx' }, shots)).toContain('screenshots');
    });

    test('refuses any other tool', () => {
        expect(verdict('Grep', {}, shots)).toContain('no Grep');
    });
});
