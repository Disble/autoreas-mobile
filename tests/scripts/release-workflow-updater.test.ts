/**
 * Structure guards for the in-app updater's release pipeline (`.github/workflows/release.yml`;
 * odd/tasks/apk-updater.md, S8). Static text assertions over the real workflow, in the style of
 * `release-workflow-cache.test.ts`: the signer pin is one constant that a build step enforces, the
 * release is created as a draft and only then made `--latest`, the monotonic check runs before
 * anything is published, the live `update.json` is compared with the generated one, and the
 * permission guard knows the two permissions and two receivers the updater adds.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The real release workflow, read once for every assertion in this file. */
const WORKFLOW = readFileSync(path.resolve(__dirname, '../../.github/workflows/release.yml'), 'utf8');

/** The signer SHA-256 of the v2.8.2 APK; changes only on a deliberate key rotation. */
const PINNED_SIGNER = '10a18376188a6c13e84300e0d36bb38b51e2a214dc56495d0c37eb084e6b8b7d';

/** Drops YAML comment lines so prose that quotes a command never satisfies an assertion. */
function stripCommentLines(source: string): string {
  return source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
}

/** Returns one `jobs.<name>` block, from its two-space key line to the next job key. */
function readJobBlock(name: string): string {
  const lines = WORKFLOW.split('\n');
  const startIndex = lines.findIndex((line) => line === `  ${name}:`);
  if (startIndex === -1) throw new Error(`release workflow has no \`${name}\` job`);
  const endIndex = lines.findIndex((line, index) => index > startIndex && /^ {2}\S/.test(line));
  return lines.slice(startIndex, endIndex === -1 ? undefined : endIndex).join('\n');
}

/** Returns the step whose `- name:` line equals `name`, comments stripped. */
function readStep(job: string, name: string): string {
  const lines = job.split('\n');
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start === -1) throw new Error(`no step named "${name}"`);
  const end = lines.findIndex((line, index) => index > start && /^ {6}- /.test(line));
  return stripCommentLines(lines.slice(start, end === -1 ? undefined : end).join('\n'));
}

/** Asserts every marker occurs in `text`, in the given order. */
function expectInOrder(text: string, markers: readonly string[]): void {
  const positions = markers.map((marker) => {
    const index = text.indexOf(marker);
    expect({ marker, found: index >= 0 }).toEqual({ marker, found: true });
    return index;
  });
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
}

describe('signer pin', () => {
  it('lives in one workflow-level env constant and is enforced in the build job', () => {
    const topLevel = WORKFLOW.split('\njobs:')[0];
    expect(stripCommentLines(topLevel)).toContain(`PINNED_SIGNER_SHA256: ${PINNED_SIGNER}`);
    expect(WORKFLOW.split(PINNED_SIGNER)).toHaveLength(2);
    const step = readStep(readJobBlock('build'), 'APK is signed with the pinned key');
    expect(step).toContain('apksigner');
    expect(step).toContain('parse-signers');
    expect(step).toContain('$PINNED_SIGNER_SHA256');
  });
});

describe('permission guard', () => {
  it('requires both updater permissions and both updater receivers', () => {
    const step = readStep(readJobBlock('build'), 'Foreground sync survived the prebuild');
    for (const needle of [
      'android.permission.REQUEST_INSTALL_PACKAGES',
      'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION',
      'expo.modules.apkupdater.ApkInstallStatusReceiver',
      'expo.modules.apkupdater.ApkUpdatedReceiver',
    ]) {
      expect(step).toContain(needle);
    }
  });
});

describe('publish flow', () => {
  const publish = stripCommentLines(readJobBlock('publish'));

  it('checks the version never goes backwards before creating anything', () => {
    expectInOrder(publish, ['releases/latest/download/update.json', 'check-monotonic', 'gh release create']);
  });

  it('creates the release as a draft, uploads update.json, then publishes it as latest', () => {
    expect(publish).toMatch(/gh release create[\s\S]*--draft/);
    expectInOrder(publish, ['gh release create', '--draft', 'gh release edit', '--draft=false', '--latest']);
    expect(publish).toMatch(/gh release create[\s\S]*update\.json[\s\S]*gh release edit/);
  });

  it('verifies the published update.json against the generated one, after publishing', () => {
    const afterLatest = publish.slice(publish.indexOf('--latest'));
    expectInOrder(afterLatest, ['releases/latest/download/update.json', 'compare --expected update.json --actual published-update.json']);
  });

  it('checks the API and the tagged asset before polling the latest URL', () => {
    const verify = stripCommentLines(readStep(readJobBlock('publish'), 'Published update.json matches the generated one'));
    expect(verify).toMatch(/GH_TOKEN:/);
    expectInOrder(verify, [
      'gh api "repos/$GITHUB_REPOSITORY/releases/latest"',
      'releases/download/$GITHUB_REF_NAME/update.json',
      'releases/latest/download/update.json',
    ]);
  });

  it('waits up to about ten minutes for the latest URL, because v2.9.0 served a 404 for 105 s', () => {
    const verify = stripCommentLines(readStep(readJobBlock('publish'), 'Published update.json matches the generated one'));
    expect(verify).toMatch(/for attempt in \$\(seq 1 20\)/);
    expect(verify).toMatch(/sleep 30/);
  });

  it('pins the repository on every gh call', () => {
    // Each command runs from `gh release` to the end of its last continuation line.
    const calls = publish.match(/gh release (?:create|edit|view)(?:[^\n]*\\\n)*[^\n]*/g) ?? [];
    expect(calls).toHaveLength(3);
    for (const call of calls) expect(call).toContain('--repo "$GITHUB_REPOSITORY"');
  });
});
