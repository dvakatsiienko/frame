import { describe, expect, it, vi } from 'vitest';

const pickFiles = vi.hoisted(() =>
    vi.fn<() => Promise<string[] | null>>(async () => null),
);
vi.mock('herdr', () => ({ pickFiles }));
const { chooseFiles, fileName, isImagePath, pictureOpenArgs, promptPath } =
    await import('./attach.js');

describe('chooseFiles, the + button', () => {
    it('attaches the files he picked, several at once', async () => {
        pickFiles.mockResolvedValueOnce(['/a/one.png', '/b/two.md']);
        expect(await chooseFiles()).toEqual(['/a/one.png', '/b/two.md']);
        expect(pickFiles).toHaveBeenLastCalledWith(
            expect.objectContaining({ multiple: true }),
        );
    });
    it('attaches nothing when the picker gives an empty list', async () => {
        pickFiles.mockResolvedValueOnce([]);
        expect(await chooseFiles()).toEqual([]);
    });
    it('attaches nothing when he cancels', async () => {
        pickFiles.mockResolvedValueOnce(null);
        expect(await chooseFiles()).toEqual([]);
    });
    it('attaches nothing when the picker fails', async () => {
        pickFiles.mockRejectedValueOnce(new Error('no picker'));
        expect(await chooseFiles()).toEqual([]);
    });
});

describe('promptPath', () => {
    it('leaves a plain path as it is', () => {
        expect(promptPath('/Users/d/shot.png')).toBe('/Users/d/shot.png');
    });
    it('escapes spaces and parentheses the way a terminal drop types them', () => {
        expect(promptPath('/Users/d/Clean Shot (2).png')).toBe(
            '/Users/d/Clean\\ Shot\\ \\(2\\).png',
        );
    });
});

describe('fileName', () => {
    it('is the last part of the path', () => {
        expect(fileName('/Users/d/notes/plan.md')).toBe('plan.md');
    });
});

describe('promptPath, the shell characters', () => {
    it('escapes brackets, an ampersand and a dollar', () => {
        expect(promptPath('/d/a [1] & $x.md')).toBe(
            '/d/a\\ \\[1\\]\\ \\&\\ \\$x.md',
        );
    });
});

describe('promptPath, letters outside ascii', () => {
    it('leaves a Cyrillic name as it is', () => {
        expect(promptPath('/d/знімок.png')).toBe('/d/знімок.png');
    });
});

describe('isImagePath, a dropped file that shows as a picture', () => {
    it('takes the picture types Claude reads, any case', () => {
        for (const p of [
            '/a/shot.png',
            '/a/b.JPG',
            '/a/c.jpeg',
            '/a/d.gif',
            '/a/e.webp',
        ])
            expect(isImagePath(p)).toBe(true);
    });

    it('leaves every other file a chip', () => {
        for (const p of [
            '/a/notes.md',
            '/a/png',
            '/a/shot.png.txt',
            '/a/.png',
            '/a/dir/',
            '/a/scan.tiff',
        ])
            expect(isImagePath(p)).toBe(false);
    });
});

describe('pictureOpenArgs, the open button on a picture', () => {
    it('starts CleanShot X annotate on the file, its path escaped', () => {
        expect(pictureOpenArgs('/Users/d/My Shots/a&b.png', true)).toEqual([
            'cleanshot://open-annotate?filepath=%2FUsers%2Fd%2FMy%20Shots%2Fa%26b.png',
        ]);
    });
    it('opens it in Preview when CleanShot is off', () => {
        expect(pictureOpenArgs('/a.png', false)).toEqual([
            '-a',
            'Preview',
            '/a.png',
        ]);
    });
});
