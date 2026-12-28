---
name: guide-react
description: Load EVERY time you write, edit, or review React/JSX components — always paired with guide-typescript for the type side.
---

# React Guide

`guide-code` carries the values that govern this one; these are the language-specific
refinements. Binding when printing React.

## Components

- **Arrow functions** — `export const Button = (props: ButtonProps) => …`; exports per `guide-typescript`.
- **`props.x` accessor — no destructuring.** The prefix keeps data origin visible at every use
  site. Destructure only when applying defaults.
- **Derived JSX lives in named consts** before the return, suffixed `JSX` (`ListJSX` for
  collections): `const optionListJSX = props.options.map(…)`.
- **Explicit `return` in map/render callbacks** — block body over implicit-return arrow: a
  `console.log`/`debugger` drops in without restructuring mid-debug.
- **Body = logic, return = markup.** The body prepares data; the return stays pure JSX. Simple
  expressions inline are fine — complexity graduates to a named const.

## React 19 (19.3)

- **`ref` is a prop** — a new component takes `ref` like any prop; `forwardRef` only where it already is.
- **With the compiler on** (`reactCompiler` in `next.config`), new code writes no `useMemo`, `useCallback` or `memo`, except as an escape hatch (a value an effect depends on); existing memoization stays unless tested out. Without it (chords, speak), memoize only a measured slow render or an effect dependency.

## Effects — the last door

`useEffect` syncs a component with something outside React: a browser api, a socket, a non-React widget. No outside system → no effect ([React's own rule](https://react.dev/learn/you-might-not-need-an-effect)). Before writing one, take the door that fits:

- a value made from props or state → computed during render
- something he did (a press, a submit, a send) → its event handler, the follow-up state set there too
- state that starts over with another item → a `key` on the component
- a store outside React → `useSyncExternalStore`
- server data → React Query, or a Server Component
- once per app load → module level, beside `createRoot`

An effect that stays:
- names its outside system in review; one that sets state from props or state is a finding
- **returns its release** (`abort()`, `clearInterval`, `unsubscribe`), so an unmount leaks nothing
- calls non-reactive logic through `useEffectEvent`, never the dependency list

## Server components (Next.js)

- **Server Components by default** — a component is RSC until it needs state, an effect, or a browser API.
- **`'use client'` sits as deep as it goes** — the smallest leaf that needs it, never a route's top.
- **`Suspense` wraps every async child**, with a fallback holding the final layout so nothing shifts
  when data lands.

## Error boundaries — `react-error-boundary`

A render error with no boundary removes the whole app. **Every meaningful section of a screen —
a panel, a list, a viewport, a header — sits in its own `<ErrorBoundary>`**, plus one at the root,
so a crash takes one section and the rest keeps working.

- **the fallback is designed**, never a raw message: it stays inside the section's own box so the
  layout holds, names what failed in plain words («the preview stopped drawing»), offers a retry
  (`resetErrorBoundary`), and keeps the error detail behind a disclosure in dev
- **the boundary wraps the section from its parent**, never from inside it: a boundary catches
  only what it wraps, so one placed inside `<Viewport>` misses a throw in `Viewport`'s own hooks
- **`resetKeys`** carry the section's input identity (the route, the selected item), so moving on
  clears the error by itself
- **errors a boundary cannot see** — event handlers, promises, timers — are routed with
  `showBoundary(error)` from `useErrorBoundary()`; `error` is `unknown` in v6, narrow it
- the root wires `createRoot`'s `onCaughtError` / `onUncaughtError` for reporting; they never
  replace a section's fallback
- the proof is a dev-only `?crash=<section>` that throws in the section's own top-level hook (a throw in a child passes even when the boundary sits wrong): the others still
  render and answer a click (the essentials in `x:drive-browser` name the check)

## Imports

Three groups, fixed order — every dependency has one obvious home:

1. **Core** — node_modules
2. **Components** — local React components
3. **Instruments** — everything else: api, helpers, styles, assets, type imports

No label comments (`/* Core */`, `/* Types */`): a formatter misplaces them; drop one you meet.

## File anatomy

One template — imports → component → styles → helpers → types:

```tsx
import { useState } from 'react';
import { cva } from 'cva';

import { SpinnerSvg } from '@/components/svg/SpinnerIcon';

export const Select = (props: SelectProps) => {
  const [isOpen, setIsOpen] = useState(false);

  const optionListJSX = props.options.map((option) => {
    return (
      <SelectItem key={option.value} value={option.value}>
        {option.label}
      </SelectItem>
    );
  });

  return (
    <SelectRoot onOpenChange={setIsOpen} open={isOpen} value={props.value}>
      <SelectTrigger className={triggerCva({ loading: props.isLoading })}>
        <SelectValue placeholder={props.isLoading ? <SpinnerSvg /> : 'Select…'} />
      </SelectTrigger>
      <SelectContent>{optionListJSX}</SelectContent>
    </SelectRoot>
  );
};

const triggerCva = cva({
  base: 'grid min-w-25 grid-flow-col gap-1 px-2 text-sm',
  variants: {
    loading: { true: 'justify-center' },
  },
});

interface SelectProps {
  isLoading?: boolean;
  onValueChange: (value: string) => void;
  options: Option[];
  value: string;
}
interface Option {
  label: string;
  value: string;
}
```

After the component, in this order, only what the file has:

- **styles** — cva variant configs, named `xxxCva`
- **helpers** — pure functions, configs, small non-component code
- **types** — every TypeScript shape, dead last; `<Component>Props` first
- Prefer inline `export const X = …`; a trailing `export { … }` block only when regrouping is
  needed

A large edit visiting an unpatterned file → propose aligning the whole file to this template.

## File layout

- **Flat file by default:** `components/Select.tsx`.
- **Folder + `index.ts` barrel** only when a component owns satellites (co-located assets, a
  `resolver.ts`, private SVGs): `LoginForm/{LoginForm.tsx, resolver.ts, img/, index.ts}`.
- **Route-local compositions** live in the route's `parts/` dir — they serve one page.

## Vendored code (shadcn `ui/`)

Owned, not sacred — **convert-on-touch**: bring a file to house style only while editing it
for real work. No style-only chore commits.

## Stack idioms

_Bytes-flavoured; apply where the stack matches._

- **cva** — variants below the component.
- **Forms** — react-hook-form + zod, resolver in its own `resolver.ts` beside the form.
