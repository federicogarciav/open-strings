// The GitHub Actions workflows (docs/PLAN.md F0.4, section 11). What matters here is that nothing
// reaches GitHub Pages unless every check passed; only a real push proves the jobs themselves run.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

type Step = {
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
  'continue-on-error'?: boolean;
};
type Job = {
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  environment?: { name: string; url: string };
  steps: Step[];
  'continue-on-error'?: boolean;
};
type Workflow = {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
};

const workflow = (file: string) =>
  parse(readFileSync(`.github/workflows/${file}`, 'utf8')) as Workflow;

// One line per step: the command it runs, or the action it uses.
const actions = (job: Job) => job.steps.map((step) => step.run?.trim() ?? step.uses ?? '');

const stepWith = (job: Job, text: string) => {
  const index = actions(job).findIndex((action) => action.includes(text));
  expect(index, `a step with "${text}"`).toBeGreaterThanOrEqual(0);
  return { index, step: job.steps[index]! };
};

const job = (file: string, name: string) => {
  const found = workflow(file).jobs[name];
  expect(found, `job "${name}" in ${file}`).toBeDefined();
  return found!;
};

describe('ci-deploy.yml', () => {
  const ci = (name: string) => job('ci-deploy.yml', name);

  it('runs on pushes to main only, with read-only permissions by default', () => {
    const { on, permissions } = workflow('ci-deploy.yml');
    expect(on).toEqual({ push: { branches: ['main'] } });
    expect(permissions).toEqual({ contents: 'read' });
  });

  it('has exactly the secrets, test and deploy jobs', () => {
    expect(Object.keys(workflow('ci-deploy.yml').jobs)).toEqual(['secrets', 'test', 'deploy']);
  });

  it('deploys only after the secrets and test jobs passed', () => {
    expect(ci('deploy').needs).toEqual(['secrets', 'test']);
    // An `if:` such as always() would deploy even when a needed job failed.
    expect(ci('deploy').if).toBeUndefined();
  });

  it('never lets a failure pass', () => {
    for (const current of Object.values(workflow('ci-deploy.yml').jobs)) {
      expect(current['continue-on-error']).toBeUndefined();
      expect(current.if).toBeUndefined();
      for (const step of current.steps) {
        expect(step['continue-on-error']).toBeUndefined();
        expect(step.run ?? '').not.toContain('|| true');
      }
    }
  });

  it('runs check, build, e2e and Lighthouse in order, then packages dist', () => {
    const test = ci('test');
    const order = [
      'npm ci',
      'npx playwright install --with-deps chromium webkit',
      'npm run check',
      'npm run build',
      'npm run test:e2e',
      'npm run test:lighthouse',
      'actions/upload-pages-artifact@',
    ].map((text) => stepWith(test, text).index);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
    // A step with its own condition could be skipped without failing the job.
    for (const index of order) expect(test.steps[index]!.if).toBeUndefined();
    expect(stepWith(test, 'actions/upload-pages-artifact@').step.with).toEqual({ path: './dist' });
  });

  it('puts gitleaks on PATH, in a folder of its own, before the checks that need it', () => {
    const test = ci('test');
    const install = stepWith(test, 'gitleaks_');
    expect(install.index).toBeLessThan(stepWith(test, 'npm run check').index);
    expect(install.step.run).toContain('sha256sum --check');
    // claude-kit.test.ts drops from PATH every folder holding gitleaks; a shared one would take
    // node or git with it.
    expect(install.step.run).toContain('echo "$RUNNER_TEMP/gitleaks" >> "$GITHUB_PATH"');
  });

  it('keeps the Playwright report when the job fails', () => {
    const { index, step } = stepWith(ci('test'), 'actions/upload-artifact@');
    expect(step.if).toBe('failure()');
    expect(step.with?.path).toContain('playwright-report');
    expect(index).toBeGreaterThan(stepWith(ci('test'), 'npm run test:e2e').index);
  });

  it('scans the full history for secrets', () => {
    const secrets = ci('secrets');
    expect(stepWith(secrets, 'actions/checkout@').step.with).toEqual({ 'fetch-depth': 0 });
    const action = stepWith(secrets, 'gitleaks/gitleaks-action@v3');
    // On a push the action only scans the pushed commits, so the whole history is scanned after it.
    const full = stepWith(secrets, 'gitleaks git');
    expect(full.index).toBeGreaterThan(action.index);
    expect(full.step.run).not.toContain('--log-opts');
  });

  it('publishes to GitHub Pages with only the permissions that needs', () => {
    const deploy = ci('deploy');
    expect(deploy.permissions).toEqual({
      contents: 'read',
      pages: 'write',
      'id-token': 'write',
    });
    expect(deploy.environment?.name).toBe('github-pages');
    expect(stepWith(deploy, 'actions/configure-pages@').index).toBeLessThan(
      stepWith(deploy, 'actions/deploy-pages@').index,
    );
    // No other job may publish.
    for (const name of ['secrets', 'test']) expect(ci(name).permissions).toBeUndefined();
  });
});

describe('mutation.yml', () => {
  it('runs weekly and on demand', () => {
    const { on } = workflow('mutation.yml');
    expect(Object.keys(on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    // Five fields with one fixed weekday: once a week.
    const [{ cron }] = on.schedule as [{ cron: string }];
    expect(cron).toMatch(/^\d{1,2} \d{1,2} \* \* [0-6]$/);
  });

  it('runs Stryker and lets it fail the job', () => {
    const mutation = job('mutation.yml', 'mutation');
    expect(stepWith(mutation, 'npm ci').index).toBeLessThan(
      stepWith(mutation, 'npm run test:mutation').index,
    );
    expect(mutation['continue-on-error']).toBeUndefined();
    for (const step of mutation.steps) expect(step['continue-on-error']).toBeUndefined();
  });
});
