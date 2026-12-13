import { execFile as execFileCb } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
const GIT_TIMEOUT_MS = 5000;

/**
 * Run a git command inside `repoPath` without invoking a shell.
 * @param {string} repoPath
 * @param {string[]} args
 * @returns {Promise<string>}
 */
async function runGit(repoPath, args) {
  const { stdout } = await execFile('git', args, {
    cwd: repoPath,
    timeout: GIT_TIMEOUT_MS,
  });
  return stdout;
}

/**
 * Strip embedded user/token credentials from HTTP(S) remote URLs.
 * @param {string | null | undefined} url
 * @returns {string | null}
 */
export function sanitizeRemoteUrl(url) {
  if (typeof url !== 'string') {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'git+http:' ||
      parsed.protocol === 'git+https:'
    ) {
      parsed.username = '';
      parsed.password = '';
      return parsed.toString();
    }
  } catch {
    // Non-URL remotes (e.g. git@github.com:org/repo.git) are returned unchanged.
  }

  return trimmed;
}

/**
 * Parse `git status --porcelain=v2 --branch` output.
 * @param {string} output
 */
function parsePorcelainV2(output) {
  let branch = null;
  let detached = false;
  let dirtyCount = 0;
  let ahead = 0;
  let behind = 0;
  let hasUpstream = false;

  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    if (!line) {
      continue;
    }

    if (line.startsWith('# branch.head ')) {
      const head = line.slice('# branch.head '.length).trim();
      if (head === '(detached)') {
        detached = true;
        branch = 'HEAD';
      } else {
        branch = head || null;
      }
      continue;
    }

    if (line.startsWith('# branch.upstream ')) {
      hasUpstream = true;
      continue;
    }

    if (line.startsWith('# branch.ab ')) {
      const match = /^# branch\.ab \+(\d+) -(\d+)/.exec(line);
      if (match) {
        ahead = Number.parseInt(match[1], 10);
        behind = Number.parseInt(match[2], 10);
      }
      continue;
    }

    if (!line.startsWith('# ')) {
      dirtyCount += 1;
    }
  }

  return { branch, detached, dirtyCount, ahead, behind, hasUpstream };
}

/**
 * Inspect a git repository's branch, dirty state, upstream divergence, last commit, and origin remote.
 * @param {string} repoPath
 */
export async function inspectRepo(repoPath) {
  const resolvedPath = path.resolve(repoPath);
  const name = path.basename(resolvedPath);

  let statusOutput;
  try {
    statusOutput = await runGit(resolvedPath, ['status', '--porcelain=v2', '--branch']);
  } catch (err) {
    return {
      name,
      path: resolvedPath,
      branch: null,
      detached: false,
      dirtyCount: 0,
      ahead: 0,
      behind: 0,
      hasUpstream: false,
      lastCommitTs: null,
      remote: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const status = parsePorcelainV2(statusOutput);

  const [lastCommitResult, remoteResult] = await Promise.allSettled([
    runGit(resolvedPath, ['log', '-1', '--format=%ct']),
    runGit(resolvedPath, ['remote', 'get-url', 'origin']),
  ]);

  let lastCommitTs = null;
  if (lastCommitResult.status === 'fulfilled') {
    const parsed = Number.parseInt(lastCommitResult.value.trim(), 10);
    if (Number.isFinite(parsed)) {
      lastCommitTs = parsed;
    }
  }

  let remote = null;
  if (remoteResult.status === 'fulfilled') {
    const sanitized = sanitizeRemoteUrl(remoteResult.value);
    remote = sanitized || null;
  }

  return {
    name,
    path: resolvedPath,
    branch: status.branch,
    detached: status.detached,
    dirtyCount: status.dirtyCount,
    ahead: status.ahead,
    behind: status.behind,
    hasUpstream: status.hasUpstream,
    lastCommitTs,
    remote,
    error: null,
  };
}
