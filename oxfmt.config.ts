import { format } from 'oxc-config-polished/format';

// a pattern here never opens with `!`: oxc-polish would read it as «every other file»
export default {
  ...format,
  ignorePatterns: [
    ...format.ignorePatterns,
    // app config read as it is, never source; the raycast extension under it has its own package.json, so it takes the default
    'import/{cloud-env,iterm2,raycast,terminal}/**',
    'import/vorssaint/*.plist',
    '**/public/**',
    'home/.claude/themes/**',
    // lazy.nvim rewrites its lock on every sync
    'home/.config/nvim/**',
    // written by claude code itself (its settings, the plugin manifests, the skills lockfile): it saves each its own way
    '**/.claude/*.json',
    '**/.claude-plugin/**',
    '**/skills-lock.json',
    // written by tools: the agents' own stores, n8n's exports, the raycast command that blocks a sender
    'home/.claude/shelf/**',
    'script/jev/**',
    '_clio/blueprints/*.n8n.json',
    'gmail/blocklist.json',
    // x-mod-holds' writer's bytes, held equal by mods/holds-file.test.ts
    'x/go/testdata/holds/**',
    // vendored herdr code, kept as herdr writes it so an update is a plain diff
    'home/.config/herdr-app/mods/x-herdr-tab-pills/picker.js',
    // the diagram-design plugin's own files, as it ships them
    'design/fixtures/diagram-design/**',
    // cc wraps a workflow script in an async function, so its top-level `return` is legal there alone
    'home/.claude/workflows/**',
    // art, drawn by scripts
    'assets/**',
    'brand/**',
  ],
  sortTailwindcss: false,
};
