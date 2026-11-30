// Files attached to the quill: picked with the + button or dropped on it, sent as their paths after
// the text (Claude Code reads a path in a prompt as a file, an image path as an image).
import { pickFiles } from 'herdr';

/** herdr's own file picker, several at once @returns {Promise<string[]>} the chosen paths; none when he cancels or it fails */
export const chooseFiles = () =>
    pickFiles({ multiple: true, prompt: 'Attach' })
        .then((paths) => paths ?? [])
        .catch(() => []);

// the picture types Claude Code reads from a path in a prompt: a dropped one shows its preview, like a paste
/** @param {string} path */
export const isImagePath = (path) => /[^/]\.(png|jpe?g|gif|webp)$/i.test(path);

/**
 * `open`'s arguments for a picture: CleanShot X's annotate on it, or macOS Preview (FRM-587 W1, the setting
 * `chatter.pictures.cleanshot`)
 * @param {string} path @param {boolean} isCleanShot
 */
export const pictureOpenArgs = (path, isCleanShot) =>
    isCleanShot
        ? [`cleanshot://open-annotate?filepath=${encodeURIComponent(path)}`]
        : ['-a', 'Preview', path];

/** @param {string} path */
export const fileName = (path) => path.split('/').filter(Boolean).pop() ?? path;

/** a path the way a file dropped on a terminal types it, spaces escaped @param {string} path */
export const promptPath = (path) =>
    path.replace(/([\s()'"[\]&$;|<>*?!#`{}\\])/g, '\\$1');

/** a message as it leaves: the words, then each file's path on its own line @param {string} text @param {string[]} files */
export const withPaths = (text, files) =>
    [text, ...files.map(promptPath)].filter(Boolean).join('\n');
