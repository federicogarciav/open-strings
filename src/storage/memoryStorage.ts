/**
 * A Web Storage stand-in kept in memory. The unit tests run in Node, which has no localStorage of
 * its own, so they hand this to LocalStorageAdapter. Quota errors are simulated by spying on
 * setItem (docs/PLAN.md section 10).
 */
export class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}
