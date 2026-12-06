// The extension bundles @apty/ui's source with Vite, and its tests run in
// Vitest; both expand import.meta.glob.
interface ImportMeta {
  glob<T>(
    pattern: string,
    options: { eager: true; import: "default" },
  ): Record<string, T>;
}
