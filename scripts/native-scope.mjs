import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { githubApi } from './github-api.mjs';

function coversPreviousHead(run, before, workflow, number) {
  return (
    run?.head_sha === before &&
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    run.event === 'pull_request' &&
    run.path === `.github/workflows/${workflow}` &&
    run.pull_requests.some((p) => p.number === number)
  );
}

// A PR path filter sees the whole PR again when the solver appends a log.
// Only reuse a successful native build when its tree already included the
// current base and *every* change adds or updates a file under dev/log/.
export async function testedLogBase({
  event,
  repository,
  workflowRef,
  request,
  cwd,
}) {
  const { before, after, pull_request: pr } = event;
  const workflow = workflowRef?.match(
    /\/\.github\/workflows\/([\w-]+\.yml)@/
  )?.[1];
  if (
    !workflow ||
    event.action !== 'synchronize' ||
    ![before, after, pr?.base?.sha].every((sha) =>
      /^[0-9a-f]{40}$/.test(sha)
    ) ||
    pr.head?.sha !== after ||
    !Number.isSafeInteger(pr.number)
  ) {
    return '';
  }

  const git = (...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  try {
    git('merge-base', '--is-ancestor', pr.base.sha, before);
    git('merge-base', '--is-ancestor', before, after);
    // Compare the actual checkout too, including any synthetic merge changes.
    git('diff', '--quiet', after, 'HEAD');
    const changes = git(
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      before,
      after
    ).split('\0');
    changes.pop();
    if (
      !changes.length ||
      changes.some((value, i) =>
        i % 2 === 0
          ? !['A', 'M'].includes(value)
          : !value.startsWith('dev/log/')
      )
    ) {
      return '';
    }

    const { workflow_runs: runs } = await request(
      'GET',
      `/repos/${repository}/actions/workflows/${workflow}/runs?event=pull_request&head_sha=${before}&per_page=1`
    );
    if (coversPreviousHead(runs[0], before, workflow, pr.number)) {
      return before;
    }
  } catch {
    console.log(
      'Could not establish previous coverage. Using the full PR scope.'
    );
  }
  return '';
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const env = process.env;
  const base = await testedLogBase({
    event: JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')),
    repository: env.GITHUB_REPOSITORY,
    workflowRef: env.GITHUB_WORKFLOW_REF,
    request: githubApi({ token: env.GITHUB_TOKEN, apiUrl: env.GITHUB_API_URL }),
  });
  if (base) {
    console.log(
      `::notice::Only development logs changed since successful run on ${base}. Reusing native checks.`
    );
  }
  appendFileSync(env.GITHUB_OUTPUT, `tested-base=${base}\n`);
}
