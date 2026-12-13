const ANSI_BOLD = '\x1b[1m';
const ANSI_DIM = '\x1b[2m';
const ANSI_RESET = '\x1b[0m';

/**
 * Sort inspected repository objects by `dirty`, `recent`, or `name`.
 * @param {Array<object>} repos
 * @param {'dirty' | 'recent' | 'name'} [mode='dirty']
 * @returns {Array<object>}
 */
export function sortRepos(repos, mode = 'dirty') {
  const list = Array.isArray(repos) ? [...repos] : [];

  if (mode === 'name') {
    return list.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  }

  if (mode === 'recent') {
    return list.sort((a, b) => {
      const tsA = typeof a.lastCommitTs === 'number' ? a.lastCommitTs : -1;
      const tsB = typeof b.lastCommitTs === 'number' ? b.lastCommitTs : -1;
      if (tsB !== tsA) {
        return tsB - tsA;
      }
      return a.name.localeCompare(b.name);
    });
  }

  return list.sort((a, b) => {
    const errA = a.error ? 1 : 0;
    const errB = b.error ? 1 : 0;
    if (errB !== errA) {
      return errB - errA;
    }

    const dirtyA = a.dirtyCount > 0 ? 1 : 0;
    const dirtyB = b.dirtyCount > 0 ? 1 : 0;
    if (dirtyB !== dirtyA) {
      return dirtyB - dirtyA;
    }
    if (b.dirtyCount !== a.dirtyCount) {
      return b.dirtyCount - a.dirtyCount;
    }

    const divA = (a.ahead || 0) + (a.behind || 0);
    const divB = (b.ahead || 0) + (b.behind || 0);
    if ((divB > 0 ? 1 : 0) !== (divA > 0 ? 1 : 0)) {
      return (divB > 0 ? 1 : 0) - (divA > 0 ? 1 : 0);
    }
    if (divB !== divA) {
      return divB - divA;
    }

    return a.name.localeCompare(b.name);
  });
}

/**
 * Format a Unix epoch timestamp (seconds) as a compact relative time string.
 * @param {number | null | undefined} ts
 * @returns {string}
 */
export function formatRelativeTime(ts) {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) {
    return '-';
  }

  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diffSec < 10) {
    return 'just now';
  }
  if (diffSec < 60) {
    return `${diffSec}s ago`;
  }
  if (diffSec < 3600) {
    return `${Math.floor(diffSec / 60)}m ago`;
  }
  if (diffSec < 86400) {
    return `${Math.floor(diffSec / 3600)}h ago`;
  }
  if (diffSec < 2592000) {
    return `${Math.floor(diffSec / 86400)}d ago`;
  }
  if (diffSec < 31536000) {
    return `${Math.floor(diffSec / 2592000)}mo ago`;
  }
  return `${Math.floor(diffSec / 31536000)}y ago`;
}

function styleText(text, code, enabled) {
  return enabled ? `${code}${text}${ANSI_RESET}` : text;
}

function formatSyncCell(repo) {
  if (repo.error) {
    return '-';
  }
  if (!repo.hasUpstream) {
    return 'no upstream';
  }
  if (repo.ahead === 0 && repo.behind === 0) {
    return 'synced';
  }
  const parts = [];
  if (repo.ahead > 0) {
    parts.push(`+${repo.ahead}`);
  }
  if (repo.behind > 0) {
    parts.push(`-${repo.behind}`);
  }
  return parts.join('/');
}

/**
 * Render an aligned monochrome ANSI table with a 1-line summary footer.
 * @param {Array<object>} repos
 * @param {{ color?: boolean }} [options]
 * @returns {string}
 */
export function formatTable(repos, { color = true } = {}) {
  if (!Array.isArray(repos) || repos.length === 0) {
    return styleText('No git repositories found.', ANSI_DIM, color);
  }

  const headers = ['REPO', 'BRANCH', 'STATUS', 'SYNC', 'UPDATED', 'REMOTE'];
  const rows = repos.map((repo) => {
    const branch = repo.error
      ? '-'
      : repo.detached
        ? `${repo.branch || 'HEAD'} (detached)`
        : repo.branch || '-';
    const status = repo.error
      ? 'error'
      : repo.dirtyCount > 0
        ? `${repo.dirtyCount} dirty`
        : 'clean';
    const sync = formatSyncCell(repo);
    const updated = formatRelativeTime(repo.lastCommitTs);
    const remote = repo.remote || '-';

    return {
      repo,
      cells: [repo.name, branch, status, sync, updated, remote],
    };
  });

  const widths = headers.map((header, colIdx) =>
    Math.max(header.length, ...rows.map((r) => r.cells[colIdx].length))
  );

  const headerLine = headers
    .map((header, idx) => (idx < headers.length - 1 ? header.padEnd(widths[idx]) : header))
    .join('  ');

  const lines = [styleText(headerLine, ANSI_BOLD, color)];

  let cleanCount = 0;
  let dirtyCount = 0;
  let aheadCount = 0;
  let behindCount = 0;
  let errorCount = 0;

  for (const { repo, cells } of rows) {
    if (repo.error) {
      errorCount += 1;
    } else if (repo.dirtyCount > 0) {
      dirtyCount += 1;
    } else {
      cleanCount += 1;
    }
    if (repo.ahead > 0) {
      aheadCount += 1;
    }
    if (repo.behind > 0) {
      behindCount += 1;
    }

    const formattedCells = cells.map((cell, idx) => {
      const padded = idx < cells.length - 1 ? cell.padEnd(widths[idx]) : cell;
      if (!color) {
        return padded;
      }
      if (idx === 0 && (repo.dirtyCount > 0 || repo.error)) {
        return styleText(padded, ANSI_BOLD, true);
      }
      if (idx === 2) {
        return repo.dirtyCount > 0 || repo.error
          ? styleText(padded, ANSI_BOLD, true)
          : styleText(padded, ANSI_DIM, true);
      }
      if (idx === 3 && (repo.ahead > 0 || repo.behind > 0)) {
        return styleText(padded, ANSI_BOLD, true);
      }
      if (idx === 4 || idx === 5 || (idx === 3 && cell === 'synced')) {
        return styleText(padded, ANSI_DIM, true);
      }
      return padded;
    });

    lines.push(formattedCells.join('  '));
  }

  const summaryParts = [
    `${repos.length} ${repos.length === 1 ? 'repo' : 'repos'}`,
    `${cleanCount} clean`,
    `${dirtyCount} dirty`,
    `${aheadCount} ahead`,
    `${behindCount} behind`,
  ];
  if (errorCount > 0) {
    summaryParts.push(`${errorCount} error`);
  }

  lines.push('');
  lines.push(styleText(summaryParts.join(', '), ANSI_DIM, color));
  return lines.join('\n');
}

function shellSingleQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

/**
 * Emit shell-safe single-quoted follow-up commands for dirty and ahead repositories.
 * @param {Array<object>} repos
 * @returns {string}
 */
export function formatCommands(repos) {
  if (!Array.isArray(repos) || repos.length === 0) {
    return '';
  }

  const commands = [];
  for (const repo of repos) {
    const quotedPath = shellSingleQuote(repo.path);
    if (repo.dirtyCount > 0) {
      commands.push(`cd ${quotedPath} && git status -sb`);
    }
    if (repo.ahead > 0) {
      commands.push(`cd ${quotedPath} && git push`);
    }
  }

  return commands.join('\n');
}
