# git-pulse

Fast multi-repo git status and health inspector.

Scans one or more directories for git repositories and prints an aligned monochrome summary table showing branch, working tree status, upstream sync state, last commit time, and remote.

## Why Zero-Dependency

`git-pulse` runs on Node.js 18+ built-ins only (`node:fs/promises`, `node:child_process`, `node:os`, `node:path`, `node:util`).

- **No third-party packages**: nothing to install, audit, or update.
- **`execFile` only**: invokes `git` directly without a shell, avoiding shell injection.
- **Credential stripping**: strips embedded userinfo from remote URLs before display.

## Quick Start

```sh
npx github:thunderbird-max/git-pulse ~/projects
```

Or install globally:

```sh
npm install -g github:thunderbird-max/git-pulse
git-pulse ~/projects
```

## CLI Flags

| Flag | Description |
| --- | --- |
| `-d, --dirty` | Show only dirty or unpushed repositories |
| `-c, --commands` | Print shell-safe follow-up commands for dirty/ahead repos |
| `--json` | Output inspection results as JSON |
| `--sort <mode>` | Sort order: `dirty`, `recent`, or `name` (default: `dirty`) |
| `--depth <n>` | Maximum directory scan depth (default: `2`) |
| `--check` | Exit with code 1 if any repo is dirty, ahead, or errored |
| `-h, --help` | Show help message |
| `-v, --version` | Show version number |

## Sample Output

```text
REPO       BRANCH  STATUS   SYNC         UPDATED  REMOTE
api        main    3 dirty  +1           2h ago   github.com/org/api
web        feat    clean    +2/-1        1d ago   github.com/org/web
scripts    main    clean    no upstream  4d ago   -
docs       main    clean    synced       2mo ago  github.com/org/docs

4 repos, 3 clean, 1 dirty, 2 ahead, 1 behind
```

Built by [Amogh Bhise](https://amoghbhise.is-a.dev) (Thunderbird).

## License

MIT
