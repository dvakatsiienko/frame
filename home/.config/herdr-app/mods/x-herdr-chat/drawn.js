// the markdown each row hands its text views, in order: the rows draw from here and find places its marks here, so a hit
// is always in what he reads

import { splitBlocks } from './blocks.js';
import { fenceAround } from './markdown-rules.js';
import { linkPaths } from './path-links.js';
import { isCardRow } from './row-id.js';
import { typedMarkdown } from './typed.js';

/** @typedef {import('./blocks.js').Block} Block */
/** @typedef {import('./row-model.js').Row} Row */

// a reply's blocks by its row, for the text and links they were cut from: each draw of a row asks for them several times
/** @type {WeakMap<Row, { blocks: Block[], links?: string[], text: string }>} */
const cut = new WeakMap();

/** a reply's blocks, unfolded @param {Row} row */
export function replyBlocks(row) {
  const had = cut.get(row);
  if (had?.text === row.text && had.links === row.links) return had.blocks;
  const blocks = splitBlocks(row.text).map((block) =>
    block.kind === 'text'
      ? { ...block, text: linkPaths(block.text, row.links ?? []) }
      : block,
  );
  cut.set(row, { blocks, links: row.links, text: row.text });

  return blocks;
}

/** a block as one text view's markdown: code goes back into its fence @param {Block} block */
export function blockSource(block) {
  if (block.kind === 'text') return keptBreaks(block.text);
  const marks = fenceAround(block.text);

  return `${ marks }${ block.lang }\n${ block.text }\n${ marks }`;
}

// a single line break inside a paragraph stays a break, as the desktop app draws it: strict markdown joined the lines
/** @param {string} text */
const keptBreaks = (text) => text.replace(/([^\n])\n(?=[^\n])/g, '$1  \n');

/** an open tool call's input as it draws @param {Row} row */
const cardSource = (row) =>
  `\`\`\`json\n${ row.calls?.[ 0 ]?.input ?? '' }\n\`\`\``;

/** @type {WeakMap<Row, { blocks: string[], text: string }>} */
const typed = new WeakMap();

/** his message, a text view a paragraph, so a triple click lands in one that is one paragraph (FRM-723) @param {Row} row */
function typedBlocks(row) {
  const { text } = row;
  const had = typed.get(row);
  if (had?.text === text) return had.blocks;
  const paragraphs = typedMarkdown(text)
    .split('\n\n')
    .filter((p) => p.trim());

  const blocks = paragraphs.length ? paragraphs : [ '' ];
  typed.set(row, { blocks, text });

  return blocks;
}

/** every text view of a row, unfolded: none for a row drawn as plain labels (a tool line, a file) @param {Row} row @returns {string[]} */
export function drawnBlocks(row) {
  if (row.kind === 'mine') return typedBlocks(row);
  if (row.kind === 'reply') return replyBlocks(row).map(blockSource);
  if (row.kind === 'side' || row.kind === 'relay')
    return row.look === 'fold' ? [] : [ row.text ];

  return row.kind === 'tool' && isCardRow(row.id) ? [ cardSource(row) ] : [];
}
