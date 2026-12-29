const key = 'clinic-my-turn';

/** The queue number of this family, kept while the browser tab is open. */
export const myNumber = {
  get: () => sessionStorage.getItem(key) ?? '',
  set: (value: string) => sessionStorage.setItem(key, value),
};
