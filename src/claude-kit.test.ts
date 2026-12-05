// The Claude Code kit and git hooks (docs/PLAN.md F0.3, section 11). Everything runs the real
// scripts and hooks; the git ones work in throwaway repositories. Needs gitleaks on PATH.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = process.cwd();
const scripts = join(root, 'scripts/claude');
const posix = (path: string) => path.replaceAll('\\', '/');
const timeout = 60_000;

// Git Bash on Windows: a bare `bash` there can resolve to WSL.
const bash =
  process.platform === 'win32'
    ? resolve(execFileSync('git', ['--exec-path']).toString().trim(), '../../../bin/bash.exe')
    : 'bash';

// Started from a git hook, GIT_DIR and friends would point the throwaway repos at this one.
const cleanEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(GIT_|LEFTHOOK|CLAUDE_)/.test(key)),
  ),
  ...extra,
});

const run = (command: string, args: string[], options: Parameters<typeof spawnSync>[2] = {}) => {
  const result = spawnSync(command, args, { env: cleanEnv(), ...options, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

const temps: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'open-strings-kit-'));
  temps.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temps) {
    // Unlink the node_modules link first so the cleanup can never follow it into the real one.
    if (existsSync(join(dir, 'node_modules'))) unlinkSync(join(dir, 'node_modules'));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const write = (dir: string, file: string, content: string) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
};

describe('hook scripts', () => {
  it('are executable in git', () => {
    const listed = execFileSync('git', ['ls-files', '--stage', '--', ':/scripts/claude/*.sh'])
      .toString()
      .trim()
      .split('\n');
    expect(listed).toHaveLength(3);
    for (const line of listed) expect(line).toMatch(/^100755 /);
  });
});

describe('.claude/settings.json', () => {
  type Hook = { matcher?: string; hooks: { command: string }[] };
  const settings = JSON.parse(readFileSync(join(root, '.claude/settings.json'), 'utf8')) as {
    permissions: { deny: string[] };
    hooks: Record<string, Hook[]>;
  };

  it.each([
    ['Stop', undefined, 'feature-gate.sh'],
    ['PreToolUse', 'Bash|PowerShell', 'bash-guard.sh'],
    ['PreToolUse', 'Edit|Write|MultiEdit|NotebookEdit', 'secret-guard.mjs'],
    ['PostToolUse', 'Edit|Write|MultiEdit', 'format-on-edit.sh'],
  ])('runs on %s (%s) the script %s', (event, matcher, script) => {
    const commands = settings.hooks[event]
      ?.filter((hook) => hook.matcher === matcher)
      .flatMap((hook) => hook.hooks.map((h) => h.command));
    expect(commands).toEqual([expect.stringContaining(`/scripts/claude/${script}`)]);
    expect(existsSync(join(scripts, script))).toBe(true);
  });

  it('denies reading and editing secret files', () => {
    const files = ['.env', '.env.*', '**/*.pem', '**/*.key', '**/*.p12', '**/*.pfx'];
    const rules = [...files, '**/id_rsa*', '**/id_ed25519*', 'secrets/**'].flatMap((file) => [
      `Read(${file})`,
      `Edit(${file})`,
    ]);
    expect(settings.permissions.deny).toEqual(expect.arrayContaining(rules));
  });
});

describe('feature-gate.sh', { timeout }, () => {
  const gate = (
    boxes: string[],
    { current = 'F0.3', blocked = false, args = [] as string[] } = {},
  ) => {
    const dir = tempDir();
    write(
      dir,
      'docs/PLAN.md',
      [
        '### F0. Foundation',
        '#### F0.3 Claude Code kit',
        ...boxes,
        '- [ ] **You:** check it on the phone',
        '#### F0.4 CI',
        '- [ ] box of another feature',
        '',
      ].join('\n'),
    );
    if (current) write(dir, '.claude/state/current-feature', `${current}\n`);
    if (blocked) write(dir, '.claude/state/blocked', 'waiting\n');
    return run(bash, [posix(join(scripts, 'feature-gate.sh')), ...args], {
      input: '',
      env: cleanEnv({ CLAUDE_PROJECT_DIR: posix(dir) }),
    });
  };

  it('exits 2 and lists the open box', () => {
    const { status, output } = gate(['- [x] finished box', '- [ ] open box']);
    expect(status).toBe(2);
    expect(output).toContain('- [ ] open box');
    expect(output).not.toContain('finished box');
    expect(output).not.toContain('another feature');
    expect(output).not.toContain('**You:**');
  });

  it('exits 0 when all boxes are ticked', () => {
    expect(gate(['- [x] finished box', '- [x] open box'])).toEqual({ status: 0, output: '' });
  });

  it.each([
    ['no feature is active', { current: '' }],
    ['a blocker is recorded', { blocked: true }],
  ])('lets the session stop when %s', (_, options) => {
    expect(gate(['- [ ] open box'], options)).toEqual({ status: 0, output: '' });
  });

  it('covers every sub-feature of a parent ID', () => {
    const { status, output } = gate(['- [ ] open box'], { current: 'F0' });
    expect(status).toBe(2);
    expect(output).toContain('- [ ] open box');
    expect(output).toContain('box of another feature');
  });

  it.each(['F99.9', 'f0.3'])('does not pass the unknown ID %s', (id) => {
    const hook = gate(['- [ ] open box'], { current: id });
    expect(hook.output).toContain(`no "#### ${id}" heading`);
    expect(hook.status).toBe(2);
    const helper = gate(['- [x] done'], { args: [id] });
    expect(helper.output).not.toContain('are ticked');
    expect(helper.status).toBe(1);
  });
});

describe.each(['with jq', 'without jq'])('bash-guard.sh %s', { timeout }, (mode) => {
  let bin: string;
  let jqUsed: string;

  // A PATH holding only what the script needs, so a jq installed on this machine can't leak in.
  beforeAll(() => {
    bin = tempDir();
    jqUsed = join(bin, 'jq-used');
    const tool = (name: string, body: string) => {
      write(bin, name, `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    const node = `"${posix(process.execPath)}"`;
    const real = (name: string) =>
      run(bash, ['-c', `command -v ${name}`]).output.trim() || `/usr/bin/${name}`;
    tool('cat', `exec "${real('cat')}" "$@"`);
    tool('node', `exec ${node} "$@"`);
    if (mode === 'with jq') {
      // Stand-in for jq -r '.tool_input.command // ""'. Any other arguments make it fail.
      const expected = JSON.stringify(['-r', '.tool_input.command // ""']);
      write(
        bin,
        'jq.cjs',
        [
          `if (JSON.stringify(process.argv.slice(2)) !== ${JSON.stringify(expected)}) process.exit(1);`,
          'let s = "";',
          'process.stdin.on("data", (d) => (s += d));',
          'process.stdin.on("end", () => process.stdout.write(JSON.parse(s).tool_input.command ?? ""));',
          '',
        ].join('\n'),
      );
      tool('jq', `: > "${posix(jqUsed)}"\nexec ${node} "${posix(join(bin, 'jq.cjs'))}" "$@"`);
    }
  });

  const guard = (command: string) =>
    run(
      bash,
      [
        '-c',
        'PATH="$(cd "$1" && pwd)"; exec "$BASH" "$2"',
        'guard',
        posix(bin),
        posix(join(scripts, 'bash-guard.sh')),
      ],
      { input: JSON.stringify({ tool_input: { command } }) },
    );

  it.each([
    'git commit --no-verify -m "x"',
    'git push --force',
    'cat .env',
    'Get-Content .\\.env',
    'cat secrets/x',
    'printenv',
    'git push -f',
    'git push origin +main',
    'git checkout -b topic',
    'git switch -c topic',
    'git commit -n -m "x"',
    'git commit -nm "x"',
    'git add . && git commit -m "x" -n',
    'LEFTHOOK=0 git commit -m "x"',
    '$env:LEFTHOOK = "0"; git commit -m "x"',
    'git -c core.hooksPath=/dev/null commit -m "x"',
    'Get-Content .\\secrets\\x',
    'type Secrets\\x',
    'cat .env*',
    'cat server.pem',
    'cat server.key',
    'cat id_rsa',
    'env',
    'Get-ChildItem Env:',
  ])('blocks %s', (command) => {
    const { status, output } = guard(command);
    expect(output).toContain('Blocked by bash-guard');
    expect(status).toBe(2);
  });

  it.each([
    'git status',
    'git push',
    'git push -n',
    'git checkout main',
    'git commit -am "x"',
    'git commit -m "explain the -n flag"',
    'git log -n 3 && git commit -m "x"',
    'env FOO=1 node x.js',
    'cat .env.example',
    'node -e "process.env.X"',
  ])('allows %s', (command) => {
    expect(guard(command)).toEqual({ status: 0, output: '' });
  });

  it(`parses the hook input ${mode}`, () => {
    guard('git status');
    expect(existsSync(jqUsed)).toBe(mode === 'with jq');
  });
});

// Invented values: they only have the shape of the real thing.
const fakeAwsKey = 'AKIAZZFAKEFAKE234567'; // gitleaks:allow
const fakeEmail = 'jordan.rivera@not-a-real-domain.dev'; // gitleaks:allow
const fakePhone = '+57 300 000 0000'; // gitleaks:allow
const fakeGitHubToken = 'ghp_q7Rk2ZpX9mVb4TnL8cWd3HsJ6yFg1AeUo5Qi'; // gitleaks:allow
// A shape only gitleaks knows: none of secret-guard's own patterns match it.
const fakeGitLabToken = 'glpat-q7Rk2ZpX9mVb4TnL8cWd'; // gitleaks:allow

describe('secret-guard.mjs', { timeout }, () => {
  const hook = (tool_input: object) =>
    run(process.execPath, [join(scripts, 'secret-guard.mjs')], {
      input: JSON.stringify({ tool_input }),
    });
  const guard = (file_path: string, content: string) => hook({ file_path, content });

  it.each([
    ['an Edit', { file_path: 'src/a.ts', new_string: fakeAwsKey }, 'AWS access key'],
    [
      'a MultiEdit',
      { file_path: 'src/a.ts', edits: [{ new_string: 'ok' }, { new_string: fakeAwsKey }] },
      'AWS access key',
    ],
    ['a NotebookEdit', { notebook_path: 'a.ipynb', new_source: fakeAwsKey }, 'AWS access key'],
    ['a notebook in secrets', { notebook_path: '/p/secrets/a.ipynb' }, 'secrets file'],
    ['a Windows .env path', { file_path: 'C:\\proj\\.env', content: 'A=1' }, 'secrets file'],
    ['a nested .env.local', { file_path: '/p/app/.env.local', content: 'A=1' }, 'secrets file'],
    ['a token only gitleaks knows', { file_path: 'a.ts', content: fakeGitLabToken }, 'gitleaks:'],
  ])('blocks %s', (_, toolInput, reason) => {
    const { status, output } = hook(toolInput);
    expect(output).toContain(reason);
    expect(status).toBe(2);
  });

  it.each([
    ['a fake AWS key', 'src/a.ts', `const id = '${fakeAwsKey}';`, 'AWS access key'],
    ['a real-looking email', 'src/a.ts', `// ${fakeEmail}`, 'email address'],
    ['a +57 phone number', 'src/a.ts', `// ${fakePhone}`, 'phone number'],
    ['the path .env', '.env', 'A=1', 'secrets file'],
  ])('blocks a Write containing %s', (_, filePath, content, reason) => {
    const { status, output } = guard(filePath, content);
    expect(output).toContain(reason);
    expect(status).toBe(2);
  });

  it.each([
    ['user@example.com', 'src/a.ts', "const email = 'user@example.com';"],
    ['.env.example', '.env.example', 'VITE_API_URL=https://example.com'],
    ['a nested .env.example', '/p/app/.env.example', 'VITE_API_URL=https://example.com'],
    [
      'fret and MIDI arrays',
      'src/a.ts',
      'const frets = [0, 3, 5, 7, 10, 12];\nconst midi = [40, 45, 50, 55, 59, 64];',
    ],
    ['a gitleaks:allow line', 'src/a.ts', `const id = '${fakeAwsKey}'; // gitleaks:allow`],
  ])('allows %s', (_, filePath, content) => {
    expect(guard(filePath, content)).toEqual({ status: 0, output: '' });
  });
});

describe('git hooks (lefthook.yml)', { timeout }, () => {
  const lefthook = join(root, 'node_modules/lefthook/bin/index.js');

  const repo = (check = 'node --version') => {
    const dir = tempDir();
    for (const file of ['lefthook.yml', 'eslint.config.js', '.prettierrc.json']) {
      copyFileSync(join(root, file), join(dir, file));
    }
    // pre-push runs `npm run check`: a stand-in here.
    write(dir, 'package.json', JSON.stringify({ type: 'module', scripts: { check } }));
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
    git(dir, 'init', '--quiet', '--initial-branch=main');
    git(dir, 'config', 'user.name', 'Test');
    git(dir, 'config', 'user.email', 'user@example.com');
    git(dir, 'config', 'core.autocrlf', 'false');
    return dir;
  };
  const git = (dir: string, ...args: string[]) => run('git', args, { cwd: dir });
  const install = (dir: string) => {
    expect(run(process.execPath, [lefthook, 'install'], { cwd: dir }).status).toBe(0);
  };
  const stage = (dir: string, file: string, content: string) => {
    write(dir, file, content);
    expect(git(dir, 'add', file).status).toBe(0);
  };
  const commits = (dir: string) => git(dir, 'rev-list', '--all', '--count').output.trim();

  // The environment with every PATH folder that holds one of these programs taken out.
  const pathWithout = (...programs: string[]) => {
    const env = cleanEnv();
    for (const key of Object.keys(env).filter((k) => k.toUpperCase() === 'PATH')) {
      env[key] = (env[key] ?? '')
        .split(delimiter)
        .filter((d) => !programs.some((exe) => existsSync(join(d, exe))))
        .join(delimiter);
    }
    return env;
  };

  it('lets a clean commit through', () => {
    const dir = repo();
    install(dir);
    stage(dir, 'src/ok.ts', 'export const ok = 1;\n');
    expect(git(dir, 'commit', '-m', 'ok').status).toBe(0);
    expect(commits(dir)).toBe('1');
  });

  it('blocks a staged fake token in pre-commit', () => {
    const dir = repo();
    install(dir);
    stage(dir, 'notes.txt', `${fakeGitHubToken}\n`);
    const { status, output } = git(dir, 'commit', '-m', 'leak');
    expect(output).toContain('leaks found: 1');
    expect(status).not.toBe(0);
    expect(commits(dir)).toBe('0');
  });

  it('blocks a commit with a lint error in pre-commit', () => {
    const dir = repo();
    install(dir);
    stage(dir, 'src/bad.ts', 'const unused = 1;\nexport const ok = 2;\n');
    const { status, output } = git(dir, 'commit', '-m', 'lint');
    expect(output).toContain('no-unused-vars');
    expect(status).not.toBe(0);
    expect(commits(dir)).toBe('0');
  });

  // Commits made before the hooks are installed, so only pre-push sees them.
  const commit = (dir: string, file: string, content: string) => {
    stage(dir, file, content);
    expect(git(dir, 'commit', '-m', file).status).toBe(0);
  };

  it.each(['without', 'with'])(
    'blocks a committed fake token in pre-push %s an upstream',
    (upstream) => {
      const dir = repo();
      if (upstream === 'with') {
        const remote = tempDir();
        git(remote, 'init', '--quiet', '--bare');
        commit(dir, 'first.txt', 'nothing secret\n');
        git(dir, 'remote', 'add', 'origin', posix(remote));
        expect(git(dir, 'push', '--quiet', '--set-upstream', 'origin', 'main').status).toBe(0);
      }
      commit(dir, 'notes.txt', `${fakeGitHubToken}\n`);
      install(dir);
      const { status, output } = run(process.execPath, [lefthook, 'run', 'pre-push'], { cwd: dir });
      expect(output).toContain('leaks found: 1');
      expect(status).not.toBe(0);
    },
  );

  it('blocks a badly formatted file in pre-commit', () => {
    const dir = repo();
    install(dir);
    stage(dir, 'src/ugly.ts', 'export const ok    = 1\n');
    const { status, output } = git(dir, 'commit', '-m', 'format');
    expect(output).toContain('Code style issues');
    expect(status).not.toBe(0);
    expect(commits(dir)).toBe('0');
  });

  it.each([
    ['passes', 'node --version', 0],
    ['fails', 'node missing-file.js', 1],
  ])('pre-push on clean history %s with the check script', (_, check, expected) => {
    const dir = repo(check);
    commit(dir, 'first.txt', 'nothing secret\n');
    install(dir);
    const { status, output } = run(process.execPath, [lefthook, 'run', 'pre-push'], { cwd: dir });
    expect(output).toContain('no leaks found');
    expect(status).toBe(expected);
  });

  it('blocks a commit when the lefthook binary cannot be found', () => {
    const dir = repo();
    install(dir);
    // As after deleting node_modules: no link, and the path baked into the hook leads nowhere.
    const hook = join(dir, '.git/hooks/pre-commit');
    const baked = `${posix(root)}/node_modules`.toLowerCase();
    let script = readFileSync(hook, 'utf8');
    for (let at; (at = script.toLowerCase().indexOf(baked)) >= 0;) {
      script = script.slice(0, at) + '/nowhere' + script.slice(at + baked.length);
    }
    writeFileSync(hook, script);
    unlinkSync(join(dir, 'node_modules'));
    stage(dir, 'notes.txt', 'nothing secret\n');
    // `npm run` puts node_modules/.bin on PATH, and on Linux the hook would find lefthook there.
    const { status, output } = run('git', ['commit', '-m', 'unchecked'], {
      cwd: dir,
      env: pathWithout('lefthook', 'lefthook.exe', 'lefthook.bat'),
    });
    expect(output).toContain("Can't find lefthook");
    expect(status).not.toBe(0);
    expect(commits(dir)).toBe('0');
  });

  it.each(['pre-commit', 'pre-push'])('fails %s with an install hint without gitleaks', (hook) => {
    const dir = repo();
    commit(dir, 'first.txt', 'nothing secret\n');
    install(dir);
    stage(dir, 'notes.txt', 'nothing secret either\n');
    const { status, output } = run(process.execPath, [lefthook, 'run', hook], {
      cwd: dir,
      env: pathWithout('gitleaks', 'gitleaks.exe'),
    });
    expect(output).toContain('winget install Gitleaks.Gitleaks');
    expect(status).not.toBe(0);
  });
});
