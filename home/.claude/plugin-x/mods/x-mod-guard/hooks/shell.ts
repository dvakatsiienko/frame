// a small reading of a shell command: enough to name each simple command, its words and what joins them.
// quoted text and comments are never read as commands; a `$( … )`, a `$(( … ))` or a backtick pair is read as a command of its
// own, and a heredoc's body is kept on its segment for the walker to read when a shell consumes it.
// the contract: the guard keeps out a model's mistakes, never a determined script (FTR § every Bash call), so this reads the
// shapes a mistake takes; a line built to hide a command from it (an ansi-c escape, a quote nested in a `${…}`, a case
// pattern inside a substitution) is no shape it reads (FRM-703 H11)

// at: the word's offset in the command, kept only for a bare word — plain characters, no quote, escape or expansion
// hasQuote: some of the word sat in quotes or behind a backslash, so the shell neither splits nor globs that part
export type Word = {
  text:        string;
  isExpanding: boolean;
  at?:         number;
  hasQuote?:   boolean;
};
export type Sep = ';' | '&&' | '||' | '|' | '&' | '(' | ')';
// one shell of its own: a `( … )`, a `$( … )`, a `<( … )`, a backtick pair, a side of a pipe, a list sent off with `&`
// isMaybe: a pipe's last side, a shell of its own in bash and none in zsh
export type Shell = Readonly<{ isMaybe?: true }>;
// subst: the commands inside this command's `$( … )` and backticks; bodies: its heredocs' text, in order
// shells: the shells of their own it runs in, the outermost first; what it changes there ends with them
export type Segment = {
  words:  Word[];
  sep:    Sep;
  subst:  Segment[];
  bodies: { text: string }[];
  shells: Shell[];
};
export type Parsed = {
  segments: Segment[];
  comments: string[];
};

// where a list and its last pipe side began, by segment; a `{ … }`, an `if` or a loop holds a list of its own
type List = { from: number; isPiped: boolean; side: number };
// the bare words that may stand before a command's own, and those among them that open and close such a list
const LEADS = new Set([ '!', 'do', 'elif', 'else', 'then', 'time' ]);
const OPENS = new Set([ 'if', 'until', 'while', '{' ]);
const OPENS_LAST = new Set([ 'case', 'for', 'select' ]);
const CLOSES = new Set([ 'done', 'esac', 'fi', '}' ]);

type Frame = {
  kind:        'dq' | 'subst' | 'group' | 'tick';
  words:       Word[];
  subst:       Segment[];
  bodies:      { text: string }[];
  text:        string;
  isWord:      boolean;
  isExpanding: boolean;
  isBare:      boolean;
  hasQuote:    boolean;
  at:          number;
  from:        number;
  lists:       List[];
};

// a `$` the shell expands: a name, a digit, `{`, `(` or a special parameter
const EXPANDS = /[A-Za-z0-9_{(@*#?!$-]/;
const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
// one Bash call reads its line through ~15 rules, each parsing it again (FRM-703 H10): the last lines' parses are kept, by
// text; a parse is only read, never changed, by every rule
const PARSES_KEPT = 32;
const parses = new Map<string, Parsed>();
export function parse(command: string): Parsed {
  const kept = parses.get(command);
  if (kept) return kept;
  const fresh = parseFresh(command);
  if (parses.size >= PARSES_KEPT)
    parses.delete(parses.keys().next().value ?? '');
  parses.set(command, fresh);

  return fresh;
}
function parseFresh(command: string): Parsed {
  const segments: Segment[] = [];
  const comments: string[] = [];
  const stack: Frame[] = [];
  let words: Word[] = [];
  let subst: Segment[] = [];
  let bodies: { text: string }[] = [];
  // isExpanding: an unquoted delimiter, so the body's `$( … )` and backticks run as it is read
  const pending: {
    delimiter:    string;
    body:         { text: string };
    isExpanding?: boolean;
  }[] = [];
  let text = '';
  let isWord = false;
  let isExpanding = false;
  let isQuoted = false;
  let isBare = false;
  let hasQuote = false;
  let at = 0;
  let i = 0;
  let lists: List[] = [{ from: 0, isPiped: false, side: 0 }];
  // where the name of a `f() { … }` stands among the words
  let nameAt = -1;

  const endWord = () => {
    if (isWord)
      words.push({
        isExpanding,
        text,
        ...(isBare && { at }),
        ...(hasQuote && { hasQuote }),
      });
    text = '';
    isWord = false;
    isExpanding = false;
    isBare = false;
    hasQuote = false;
  };
  // every command since `from` runs in one more shell, around those it has
  const inShell = (from: number, shell: Shell = {}) => {
    for (const s of segments.slice(from)) s.shells.unshift(shell);
  };
  // a list that opens or closes with this command's leading words
  const nest = () => {
    let n = 0;

    for (; n < words.length; n++) {
      const word = words[ n ];
      if (word?.at === undefined) return;
      // a function's name stands before its body's `{`
      if (word.text === 'function') n++;
      if (word.text === 'function' || n === nameAt) continue;
      // a redirect may be glued to a closer: `}>/dev/null`
      const lead = word.text.replace(/[<>].*$/s, '');
      const from = lists.at(-1)?.side ?? 0;
      if (OPENS.has(lead) || OPENS_LAST.has(lead))
        lists.push({ from, isPiped: false, side: from });
      else if (CLOSES.has(lead) && lists.length > 1) lists.pop();
      if (!OPENS.has(lead) && !LEADS.has(lead)) break;
    }
    // zsh closes a brace group at a bare `}` that ends its last command too: `{ cd x; ls }`
    const last = words.at(-1);
    if (
      n < words.length - 1 &&
      last?.at !== undefined &&
      last.text === '}' &&
      lists.length > 1
    )
      lists.pop();
  };
  const endSide = (sep: Sep) => {
    const list = lists.at(-1);
    // `a |` at a line's end goes on below
    if (!list || list.side === segments.length) return;
    if (sep === '|') inShell(list.side);
    else if (list.isPiped) inShell(list.side, { isMaybe: true });
    if (sep === '&') inShell(list.from);
    list.isPiped = sep === '|';
    list.side = segments.length;
    if (sep === ';' || sep === '&' || sep === ')') list.from = segments.length;
  };
  const endSegment = (sep: Sep) => {
    endWord();
    nest();
    if (words.length) segments.push({ bodies, sep, shells: [], subst, words });
    else {
      // `(a) | b`: the pipe joins the group's last command to what follows
      const last = segments.at(-1);
      if (last?.sep === ')' && sep !== ')') last.sep = sep;
    }
    endSide(sep);
    words = [];
    subst = [];
    bodies = [];
    nameAt = -1;
  };
  // plain: one literal character read as itself; anything else ends the word's bareness
  const add = (s: string, isPlain = false) => {
    if (!isWord) at = i;
    isBare = isPlain && (isBare || !isWord);
    text += s;
    isWord = true;
  };
  const open = (kind: Frame[ 'kind' ]) => {
    stack.push({
      at,
      bodies,
      from: segments.length,
      hasQuote,
      isBare,
      isExpanding,
      isWord,
      kind,
      lists,
      subst,
      text,
      words,
    });
    lists = [{ from: segments.length, isPiped: false, side: segments.length }];
    words = [];
    subst = [];
    bodies = [];
    text = '';
    isWord = false;
    isExpanding = false;
    isQuoted = false;
  };
  // the inner commands end; the outer one goes on where it stopped, the substitution standing in its word
  const close = () => {
    endSegment(')');
    const frame = stack.pop();
    if (!frame) return;
    inShell(frame.from);
    ({ lists } = frame);
    const inner = segments.slice(frame.from);
    ({ words, text, isWord, isExpanding, isBare, at, hasQuote, bodies } =
      frame);
    subst = [ ...frame.subst, ...inner ];
    // `f()` ends the name: the `{` after it opens the body, a word of its own
    if (frame.kind === 'group') {
      if (!inner.length) {
        endWord();
        nameAt = words.length - 1;
      }

      return;
    }
    add('$(…)');
    isExpanding = true;
  };
  // a substitution that sat inside double quotes resumes them
  const resume = () => {
    if (stack.at(-1)?.kind !== 'dq') return;
    stack.pop();
    isQuoted = true;
  };
  // a quote around a substitution is a marker frame: closing the substitution resumes the quote
  const quoted = (kind: Frame[ 'kind' ]) => {
    if (isQuoted)
      stack.push({
        at:          0,
        bodies:      [],
        from:        segments.length,
        hasQuote:    false,
        isBare:      false,
        isExpanding: false,
        isWord:      false,
        kind:        'dq',
        lists,
        subst:       [],
        text:        '',
        words:       [],
      });
    open(kind);
  };
  const dollar = () => {
    const next = command[ i + 1 ] ?? '';
    if (EXPANDS.test(next)) isExpanding = true;
    // `$(( … ))` with no command inside is arithmetic, kept as one word (its `<<` is a shift, no heredoc); one holding a
    // `$( … )` or a backtick is read as a substitution holding a group, and a `$((` with no `))` is bash's subshell
    if (next === '(' && command[ i + 2 ] === '(') {
      const end = command.indexOf('))', i + 3);
      const inner = end < 0 ? '' : command.slice(i + 3, end);
      if (end >= 0 && !/\$\(|`/.test(inner)) {
        add(command.slice(i, end + 2));
        i = end + 2;

        return;
      }
    }
    if (next === '(') {
      i += 2;
      quoted('subst');

      return;
    }
    // ansi-c quoting: `$'rm'` is the word rm, its escapes kept as typed; inside double quotes `$'` is plain text
    if (next === "'" && !isQuoted) {
      // `\'` is a quote inside the word, so the word ends at the first quote no backslash escapes
      let end = i + 2;

      while (end < command.length && command[ end ] !== "'")
        end += command[ end ] === '\\' ? 2 : 1;
      if (end >= command.length) end = -1;
      add(command.slice(i + 2, end < 0 ? undefined : end));
      hasQuote = true;
      i = end < 0 ? command.length : end + 1;

      return;
    }
    NAME.lastIndex = i + 1;
    const name = NAME.exec(command)?.[ 0 ];
    if (!name) {
      add('$');
      i++;

      return;
    }
    add(`$${ name }`);
    i += name.length + 1;
  };
  const skipHeredocs = () => {
    while (pending.length) {
      const { delimiter, body, isExpanding } = pending.shift() ?? {
        body:      { text: '' },
        delimiter: '',
      };
      const lines: string[] = [];

      while (i < command.length) {
        const end = command.indexOf('\n', i);
        const line = command.slice(i, end < 0 ? undefined : end);
        i = end < 0 ? command.length : end + 1;
        if (line.trim() === delimiter) break;
        lines.push(line);
      }
      body.text = lines.join('\n');
      // an unquoted body expands as a double-quoted string does, so its substitutions run as commands of the line; a
      // `"` is escaped unless a backslash already does it, and the last segment is the string itself
      if (isExpanding)
        segments.push(
          ...parse(
            `"${ body.text.replace(/(\\*)"/g, (m, bs: string) => (bs.length % 2 ? m : `${ bs }\\"`)) }"`,
          )
            .segments.slice(0, -1)
            // a parse is kept and shared, and this one gains shells here
            .map((s) => ({ ...s, shells: [ ...s.shells ] })),
        );
    }
  };
  const heredoc = () => {
    endWord();
    i += 2;
    if (command[ i ] === '-') i++;

    while (command[ i ] === ' ' || command[ i ] === '\t') i++;
    // the delimiter is one word with its quotes removed, as bash reads it: `<<E"F"` and `<<"E"F` both end at EF
    let delimiter = '';
    let isQuotedEnd = false;

    while (i < command.length && !/[\s;&|<>()]/.test(command[ i ] ?? '')) {
      const ch = command[ i ] ?? '';
      if (ch === "'" || ch === '"' || ch === '\\') isQuotedEnd = true;
      if (ch === "'" || ch === '"') {
        const end = command.indexOf(ch, i + 1);
        delimiter += command.slice(i + 1, end < 0 ? undefined : end);
        i = end < 0 ? command.length : end + 1;
      } else if (ch === '\\') {
        delimiter += command[ i + 1 ] ?? '';
        i += 2;
      } else {
        delimiter += ch;
        i++;
      }
    }
    if (delimiter) {
      const body = { text: '' };
      pending.push({
        body,
        delimiter,
        ...(!isQuotedEnd && { isExpanding: true }),
      });
      bodies.push(body);
    }
  };

  while (i < command.length) {
    const c = command[ i ] ?? '';
    const next = command[ i + 1 ] ?? '';
    if (isQuoted) {
      if (c === '"') {
        isQuoted = false;
        i++;
      } else if (c === '\\') {
        add(next);
        i += 2;
      } else if (c === '$') dollar();
      else if (c === '`') {
        i++;
        quoted('tick');
      } else {
        add(c);
        i++;
      }
    } else if (c === '\n') {
      i++;
      endSegment(';');
      skipHeredocs();
    } else if (c === ' ' || c === '\t') {
      endWord();
      i++;
    } else if (c === '#' && !isWord) {
      const end = command.indexOf('\n', i);
      comments.push(command.slice(i + 1, end < 0 ? undefined : end));
      i = end < 0 ? command.length : end;
    } else if (c === '\\') {
      add(next === '\n' ? '' : next);
      hasQuote = true;
      i += 2;
    } else if (c === "'") {
      const end = command.indexOf("'", i + 1);
      add(command.slice(i + 1, end < 0 ? undefined : end));
      hasQuote = true;
      i = end < 0 ? command.length : end + 1;
    } else if (c === '"') {
      isWord = true;
      isBare = false;
      hasQuote = true;
      isQuoted = true;
      i++;
    } else if (c === '$') {
      dollar();
    } else if (c === '`') {
      i++;
      if (stack.at(-1)?.kind === 'tick') {
        close();
        resume();
      } else open('tick');
    } else if (c === '(') {
      i++;
      open('group');
    } else if (c === ')') {
      i++;
      close();
      resume();
    } else if (c === ';') {
      i += next === ';' ? 2 : 1;
      endSegment(';');
    } else if (c === '&') {
      if (next === '&') {
        i += 2;
        endSegment('&&');
      } else if (next === '>' || /[<>]$/.test(text)) {
        add('&');
        i++;
      } else {
        i++;
        endSegment('&');
      }
    } else if (c === '|' && /^\d*&?>$/.test(text)) {
      // `>|` truncates its target like `>`
      add('|');
      i++;
    } else if (c === '|') {
      if (next === '|') {
        i += 2;
        endSegment('||');
      } else {
        i += next === '&' ? 2 : 1;
        endSegment('|');
      }
    } else if (c === '<' && next === '<' && command[ i + 2 ] === '<') {
      // a herestring: `<<<` is a word of its own, its string the next
      endWord();
      add('<<<');
      endWord();
      i += 3;
    } else if (c === '<' && next === '<' && command[ i + 2 ] !== '<') {
      heredoc();
    } else {
      add(c, true);
      i++;
    }
  }

  while (stack.length)
    if (stack.at(-1)?.kind === 'dq') stack.pop();
    else close();
  endSegment(';');

  return { comments, segments };
}
