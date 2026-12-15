import { describe, expect, test, vi } from 'vitest';

vi.mock('herdr', () => ({}));

const { groundTurned } = await import('./ground.js');

const layoutWith = (image: string) =>
    `{\n    "background": {\n        "image": "${image}",\n        "fit": "cover"\n    },\n    "id": "root"\n}\n`;

describe('the window ground follows light and dark', () => {
    test('dark turns the day picture to the night one, the rest of the file kept', () => {
        expect(
            groundTurned(layoutWith('backgrounds/ground-day.svg'), true),
        ).toBe(layoutWith('backgrounds/ground-night.svg'));
    });

    test('light turns the night picture back to the day one', () => {
        expect(
            groundTurned(layoutWith('backgrounds/ground-night.svg'), false),
        ).toBe(layoutWith('backgrounds/ground-day.svg'));
    });

    test('a ground already right writes nothing', () => {
        expect(
            groundTurned(layoutWith('backgrounds/ground-night.svg'), true),
        ).toBeNull();
    });

    test('a picture of his own is left alone', () => {
        expect(
            groundTurned(layoutWith('backgrounds/sky.jpg'), true),
        ).toBeNull();
    });
});
