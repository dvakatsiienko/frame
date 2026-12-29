import { lint } from 'oxc-config-polished/lint';

// an add-on written in JS costs up to 0.5 s a run, so only `names` loads, and only for a tsx file. the look is not here:
// `oxc-polish --check` holds it
const ADD_ONS = /^(names|query|tailwind|turbo)\//;
const { 'names/boolean-prop-naming': booleanPropNaming } = lint.rules;
const builtIn = Object.fromEntries(
  Object.entries(lint.rules).filter(([ name ]) => !ADD_ONS.test(name)),
);

export default {
  ...lint,
  ignorePatterns: [
    // links to code read at its own path: a second read reports each find twice
    'cc/**',
    'home/.claude/x-plugin-duet/skills/**',
    // app config read as it is, never source; the raycast extensions and the scripts beside it are ours
    'import/**',
    '!import/raycast',
    '!import/raycast/extensions',
    '!import/raycast/extensions/**',
    '!import/vorssaint',
    '!import/vorssaint/*.ts',
    '**/public/**',
    'home/.config/nvim/**',
    // written by tools
    'home/.claude/shelf/**',
    // vendored herdr code, kept as herdr writes it so an update is a plain diff
    'home/.config/herdr-app/mods/x-herdr-tab-pills/picker.js',
    // its own pnpm root
    '_clio/blueprints/excalidraw/**',
    // cc wraps a workflow script in an async function, so its top-level `return` is legal there alone
    'home/.claude/workflows/**',
    // art, drawn by scripts
    'assets/**',
    'brand/**',
  ],
  jsPlugins: [],
  overrides: [
    ...lint.overrides.filter(
      ({ rules }) => !Object.keys(rules).some((name) => ADD_ONS.test(name)),
    ),
    {
      files:     [ '**/*.{jsx,tsx}' ],
      jsPlugins: lint.jsPlugins.filter(({ name }) => name === 'names'),
      rules:     { 'names/boolean-prop-naming': booleanPropNaming },
    },
    // herdr and raycast load a mod or a command through its default export
    {
      files: [
        'home/.config/herdr-app/mods/**',
        'home/.claude/plugin-x/skills/herdr/scripts/probe-*/**',
        'import/raycast/extensions/**',
      ],
      rules: { 'import/no-default-export': 'off' },
    },
    // a test splits a fake key or a shell `${`, so no scanner reads it as real: 9 finds
    {
      files: [ '**/*.test.ts' ],
      rules: { 'no-useless-concat': 'off' },
    },
  ],
  rules: {
    ...builtIn,
    // a promise ignores what its executor returns: 116 finds, each a timer or a listener, none a bug
    'no-promise-executor-return':  'off',
    // frame's strings hold shell and code that say `${…}`: 16 finds, none a forgotten template
    'no-template-curly-in-string': 'off',
    // a field named to leave it out of the rest, `{ shown: _, ...ask }`: 5 finds; an argument named `_`: 4
    'no-unused-vars':              [
      'error',
      {
        argsIgnorePattern:  '^_',
        ignoreRestSiblings: true,
        varsIgnorePattern:  '^_',
      },
    ],
  },
};
