#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { formatCommands, formatTable, sortRepos } from '../src/formatter.js';
import { inspectRepo } from '../src/inspector.js';
import { mapWithConcurrency, scanRepos } from '../src/scanner.js';

const VALID_SORTS = new Set(['dirty', 'recent', 'name']);

function expandHome(inputPath) {
  if (inputPath === '~') {
    return os.homedir();
  }
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function printHelp() {
  console.log(`Usage: git-pulse [options] [paths...]

Inspect git repositories under one or more directories (defaults to current directory).

Options:
  -d, --dirty             Show only dirty or unpushed repositories
  -c, --commands          Print shell-safe follow-up commands for dirty/ahead repos
      --json              Output inspection results as JSON
      --sort <mode>       Sort order: dirty, recent, or name (default: dirty)
      --depth <n>         Maximum directory scan depth (default: 2)
      --check             Exit with code 1 if any repo is dirty, ahead, or errored
  -h, --help              Show this help message
  -v, --version           Show version number`);
}

async function getVersion() {
  const pkgUrl = new URL('../package.json', import.meta.url);
  const raw = await readFile(pkgUrl, 'utf8');
  const pkg = JSON.parse(raw);
  return pkg.version || '0.0.0';
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        dirty: { type: 'boolean', short: 'd', default: false },
        commands: { type: 'boolean', short: 'c', default: false },
        json: { type: 'boolean', default: false },
        sort: { type: 'string', default: 'dirty' },
        depth: { type: 'string', default: '2' },
        check: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const { values, positionals } = parsed;

  if (values.help) {
    printHelp();
    return;
  }

  if (values.version) {
    console.log(await getVersion());
    return;
  }

  if (!VALID_SORTS.has(values.sort)) {
    console.error(`Error: Invalid --sort value "${values.sort}". Expected dirty, recent, or name.`);
    process.exit(1);
  }

  const maxDepth = Number.parseInt(values.depth, 10);
  if (!Number.isFinite(maxDepth) || maxDepth < 0 || String(maxDepth) !== values.depth.trim()) {
    console.error(`Error: Invalid --depth value "${values.depth}". Expected a non-negative integer.`);
    process.exit(1);
  }

  const roots =
    positionals.length > 0
      ? positionals.map((p) => path.resolve(expandHome(p)))
      : [process.cwd()];

  const repoPaths = await scanRepos(roots, { maxDepth });
  const inspected = await mapWithConcurrency(repoPaths, 6, inspectRepo);
  const sorted = sortRepos(inspected, values.sort);
  const displayed = values.dirty
    ? sorted.filter((repo) => repo.dirtyCount > 0 || repo.ahead > 0)
    : sorted;

  const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

  if (values.json) {
    console.log(JSON.stringify(displayed, null, 2));
  } else if (values.commands) {
    const cmds = formatCommands(displayed);
    if (cmds) {
      console.log(cmds);
    }
  } else {
    console.log(formatTable(displayed, { color: useColor }));
  }

  if (values.check) {
    const hasIssues = inspected.some(
      (repo) => repo.dirtyCount > 0 || repo.ahead > 0 || Boolean(repo.error)
    );
    if (hasIssues) {
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
