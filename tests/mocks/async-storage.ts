// In-memory stand-in for the old storage used by Kanakku before v1.2 (needed for the migration test).
export const store = new Map<string, string>();
export default {
  multiGet: async (keys: string[]) => keys.map(k => [k, store.get(k) ?? null] as [string, string | null]),
  multiRemove: async (keys: string[]) => { keys.forEach(k => store.delete(k)); },
  getItem: async (k: string) => store.get(k) ?? null,
  setItem: async (k: string, v: string) => { store.set(k, v); },
};
