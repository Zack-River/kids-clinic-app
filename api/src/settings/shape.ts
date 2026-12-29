/** Parts of the app that a place turns on or off. */
export const modules = ['vaccines', 'growth', 'games', 'beds', 'surgery', 'emergency', 'tests', 'bills'] as const;
export type Module = (typeof modules)[number];

/** Each colour is dark enough for white letters on it, in both languages. */
export const colours = ['teal', 'blue', 'violet', 'plum', 'forest', 'slate'] as const;
