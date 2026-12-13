import { readdir } from 'node:fs/promises';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.next', 'dist']);

/**
 * Execute an async mapper over items with bounded concurrency.
 * @template T, R
 * @param {T[]} items
 * @param {number} [limit=6]
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export async function mapWithConcurrency(items, limit = 6, fn) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const concurrency = Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 6);
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current], current);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

/**
 * Discover directories containing a `.git` file or directory up to `maxDepth`.
 * Stops descending into subdirectories once a repo root is found.
 * @param {string | string[]} roots
 * @param {{ maxDepth?: number }} [options]
 * @returns {Promise<string[]>}
 */
export async function scanRepos(roots, { maxDepth = 2 } = {}) {
  const rootList = Array.isArray(roots) ? roots : [roots];
  const depthLimit = Math.max(0, Number.isFinite(maxDepth) ? Math.floor(maxDepth) : 2);
  const discovered = new Set();

  async function walk(dir, depth) {
    if (depth > depthLimit) {
      return;
    }

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const hasGit = entries.some(
      (entry) => entry.name === '.git' && (entry.isDirectory() || entry.isFile())
    );

    if (hasGit) {
      discovered.add(dir);
      return;
    }

    if (depth === depthLimit) {
      return;
    }

    const subdirs = entries.filter(
      (entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name) && entry.name !== '.git'
    );

    await Promise.all(
      subdirs.map((entry) => walk(path.join(dir, entry.name), depth + 1))
    );
  }

  await Promise.all(rootList.map((root) => walk(path.resolve(root), 0)));
  return Array.from(discovered).sort();
}
