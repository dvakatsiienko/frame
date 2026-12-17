# every probe mod reads a made-up home and made-up threads: the import of herdr goes through one file
import os,re,glob,json
M=os.path.expanduser('~/.cache/herdr-probe/mods'); H=os.path.expanduser('~/.cache/herdr-probe/scene')
pids=json.load(open(H+'/pids.json'))
W='''export * from 'herdr';
import * as real from 'herdr';
const PIDS = %s;
const NAMES = ['clio', 'herdr codie', 'designer', 'crow', 'starry'];
const STATUS = ['working', 'done', 'blocked', 'idle', 'idle'];
export const home = () => '%s';
const program = { agent: true, color: '#d97757', icon: 'icons/claude.svg', key: 'claude', name: 'Claude Code', shell: false, tile: '#1b1b1b', tint: true };
const own = () => real.agents()[0]?.program ?? program;
export const agents = () => NAMES.map((n, i) => ({ address: `demo${i}`, app: 'claude-code', focused: i === FOCUS, pane: `dp${i}`, pane_name: null, pinned: false, program: own(), seq: 9 - i, since: Date.now() - 60000, space: i === 3 ? 's2' : 's1', space_name: i === 3 ? 'crow' : 'frame', status: STATUS[i], tab: `dt${i}`, tab_index: i, tab_name: n, title: n }));
export const terminals = () => NAMES.map((n, i) => ({ address: `demo${i}`, argv: ['claude'], name: n, pid: PIDS[i], program: own(), state: 'live', status: STATUS[i] }));
const tab = (n, i) => ({ active: i === FOCUS, changed_at: null, id: `dt${i}`, index: i, name: n, named: true, panes: 1, settled: false, settled_at: null, status: STATUS[i], working_since: null, zoomed: false });
export const spaces = () => [{ active: true, branch: 'main', folder: '/', id: 's1', index: 0, machine: null, name: 'frame', named: true, status: 'working', tabs: NAMES.map(tab) }];
export const panes = () => NAMES.map((n, i) => ({ app: 'claude-code', branch: 'main', cwd: '%s', focused: i === FOCUS, movable: false, name: null, pane: `dp${i}`, program: own(), program_background: null, status: STATUS[i], tab: `dt${i}`, terminal: `demo${i}`, title: n, zoomed: false }));
const FOCUS = __F__;
export const focused = () => ({ ...real.focused(), __FOC__ });
export const hc = async (args, options) => {
    const at = /demo(\\d)/.exec(args.join(' '));
    if (!at) return real.hc(args, options);
    if (args[0] === 'get') return { code: 0, stderr: '', stdout: JSON.stringify({ address: `demo${at[1]}`, argv: ['claude'], foreground: { pid: PIDS[at[1]] }, pid: PIDS[at[1]], state: 'live' }) };
    if (args[0] === 'read') return { code: 0, stderr: '', stdout: __SCREEN__ };
    return { code: 1, stderr: 'a made-up thread', stdout: '' };
};
export const exec = async (cmd, args = [], options) => {
    if (cmd === 'ps' && args[0] === 'eww') {
        const of = (p) => `claude HC_TERMINAL_ID=demo${PIDS.indexOf(Number(p))}`;
        const asked = args[args.length - 1].split(',');
        return { code: 0, stderr: '', stdout: asked.map((p) => (args[2] === 'command=' ? of(p) : `${p} 01:00:00 ${of(p)}`)).join('\\n') };
    }
    if (/fleet/.test(args.join(' '))) return real.exec(cmd, args, options);
    const line = [cmd, ...args].join(' ');
    const at = /demo(\\d)/.exec(line);
    if (at && / get /.test(line)) return { code: 0, stderr: '', stdout: JSON.stringify({ address: `demo${at[1]}`, argv: ['claude'], foreground: { pid: PIDS[at[1]] }, pid: PIDS[at[1]], state: 'live' }) };
    if (at) return { code: 1, stderr: 'a made-up thread', stdout: '' };
    return real.exec(cmd, args, options);
};
'''%(json.dumps(pids),H,H)
import sys
F=int(sys.argv[2]) if len(sys.argv)>2 else 0
SC=json.dumps(open(os.environ['SCREEN']).read()) if os.environ.get('SCREEN') else json.dumps(' Bash command\n\n   git push origin demo\n   Push the demo branch\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don’t ask again for git push\n   3. No, and tell Claude what to do\n')
W=W.replace('__F__',str(F)).replace('__FOC__',"agent: null, cwd: home(), pane: `dp${FOCUS}`, shown: null, space: 's1', tab: `dt${FOCUS}`, terminal: `demo${FOCUS}`").replace('__SCREEN__',SC)
n=0
for mod in sys.argv[1].split(','):
    d=f'{M}/{mod}'; open(d+'/zz-scene.js','w').write(W)
    for f in glob.glob(d+'/*.js'):
        if f.endswith('zz-scene.js'): continue
        t=open(f).read(); u=re.sub(r"from 'herdr';","from './zz-scene.js';",t)
        if u!=t: open(f,'w').write(u); n+=1
print('wrapped',n)
