#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { githubApi } from './github-api.mjs';

// Quote newlines and escape modern and legacy workflow command delimiters.
const quote = (value) =>
  JSON.stringify(String(value))
    .replaceAll('::', '\\u003a\\u003a')
    .replaceAll('##[', '##\\u005b');

function reportsIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    return entry.isDirectory()
      ? reportsIn(file)
      : entry.isFile() && /\.sarif(?:\.json)?$/.test(entry.name)
        ? [file]
        : [];
  });
}

function describeNotification(notification) {
  const descriptor =
    notification?.descriptor?.id ??
    notification?.associatedRule?.id ??
    'unknown diagnostic';
  const locations = Array.isArray(notification?.locations)
    ? notification.locations
        .map((location) => {
          const physical = location?.physicalLocation;
          return `${physical?.artifactLocation?.uri ?? 'unknown location'}:${physical?.region?.startLine ?? '?'}`;
        })
        .join(', ')
    : '';
  return `${descriptor} ${locations}`;
}

function validNotification(notification, message, level) {
  return (
    notification &&
    !Array.isArray(notification) &&
    typeof notification === 'object' &&
    typeof message === 'string' &&
    ['error', 'warning', 'note', 'none'].includes(level)
  );
}

function invocationDiagnostics(invocation, file, runIndex) {
  const failures = [];
  for (const key of [
    'toolExecutionNotifications',
    'toolConfigurationNotifications',
  ]) {
    const notifications = invocation[key];
    if (notifications === undefined) {
      continue;
    }
    if (!Array.isArray(notifications)) {
      failures.push(`${file} run ${runIndex}: malformed ${key}`);
      continue;
    }
    for (const notification of notifications) {
      const level = notification?.level ?? 'warning';
      const message =
        notification?.message?.text ?? notification?.message?.markdown;
      if (!validNotification(notification, message, level)) {
        failures.push(`${file} run ${runIndex}: malformed ${key} notification`);
      } else if (level === 'error' || level === 'warning') {
        failures.push(
          `${file} run ${runIndex}: ${key} ${describeNotification(notification)} [${level}] ${message}`
        );
      }
    }
  }
  return failures;
}

function checkRun(run, index, file) {
  if (
    typeof run?.tool?.driver?.name !== 'string' ||
    !run.tool.driver.name.trim() ||
    !Array.isArray(run.results) ||
    (run.invocations !== undefined &&
      (!Array.isArray(run.invocations) ||
        run.invocations.some(
          (invocation) => invocation?.executionSuccessful !== true
        )))
  ) {
    throw new Error(
      `Invalid results/tool or unsuccessful invocation in run ${index}`
    );
  }
  return [
    ...(run.invocations ?? []).flatMap((invocation) =>
      invocationDiagnostics(invocation, file, index)
    ),
    ...run.results.map(
      (finding) =>
        `${file} run ${index}: ${finding?.ruleId ?? 'unknown rule'} [${finding?.level ?? 'unspecified severity'}] ${finding?.message?.text ?? 'CodeQL finding'}`
    ),
  ];
}

function checkReport(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  if (
    report?.version !== '2.1.0' ||
    !Array.isArray(report.runs) ||
    !report.runs.length
  ) {
    throw new Error('Invalid SARIF version or missing runs');
  }
  return report.runs.flatMap((run, index) => {
    try {
      return checkRun(run, index, file);
    } catch (error) {
      return [`${file}: ${error.message}`];
    }
  });
}

function checkInterpreter(directory, failures) {
  const logs = join(directory, 'interpreter');
  try {
    const evidenceFiles = readdirSync(logs).filter((name) =>
      name.endsWith('.log')
    );
    if (!evidenceFiles.length) {
      failures.push('Missing CodeQL interpreter logs');
    }
    for (const name of evidenceFiles) {
      const content = readFileSync(join(logs, name), 'utf8');
      if (!content.trim() || /\b(?:ERROR|FATAL)\b/.test(content)) {
        failures.push(`Empty or failed CodeQL interpreter log: ${name}`);
      }
    }
  } catch (error) {
    failures.push(error.message);
  }
}

export function checkCodeqlResults(directory, log = console.error) {
  const files = reportsIn(directory);
  if (!files.length) {
    throw new Error(`Missing CodeQL SARIF reports: ${directory}`);
  }
  const failures = [];
  checkInterpreter(directory, failures);
  for (const file of files) {
    try {
      failures.push(...checkReport(file));
    } catch (error) {
      failures.push(`${file}: ${error.message}`);
    }
  }
  for (const failure of failures) {
    log(quote(failure));
  }
  if (failures.length) {
    throw new Error(
      `CodeQL result gate rejected ${failures.length} finding(s) or report error(s)`
    );
  }
  return files.length;
}

// The upload can say "complete" while its analysis has an error (#353).
// Each matrix job submits exactly one language and one SARIF report.
export async function checkCodeqlUpload(env, request) {
  const { CODEQL_SARIF_ID: id, GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = env;
  if (!id || !repo || !sha) {
    throw new Error('Missing CodeQL SARIF ID, repository or revision');
  }
  const records = await request(
    'GET',
    `/repos/${repo}/code-scanning/analyses?sarif_id=${encodeURIComponent(id)}`
  );
  if (env.CODEQL_UPLOAD_VERBOSE === '1') {
    console.log(
      quote(
        `SARIF ${id} on ${sha}, analysis ${records?.[0]?.id}, count ${records?.length}`
      )
    );
  }
  verifyStoredAnalysis(records, id, sha);
}

function verifyStoredAnalysis(records, id, sha) {
  const analysis = records?.[0];
  if (
    !Array.isArray(records) ||
    records.length !== 1 ||
    analysis?.sarif_id !== id ||
    analysis.commit_sha !== sha ||
    analysis.tool?.name !== 'CodeQL'
  ) {
    throw new Error(`Missing or mismatched CodeQL analysis for SARIF ${id}`);
  }
  if (
    analysis.error !== '' ||
    analysis.warning !== '' ||
    analysis.results_count !== 0
  ) {
    throw new Error(
      `CodeQL analysis ${analysis.id} for SARIF ${id}: ${analysis.error || analysis.warning || 'expected zero findings and clean diagnostics'}. Inspect the stored analysis and rerun the affected job after resolving the error.`
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    if (process.argv[2] === '--verify-upload') {
      await checkCodeqlUpload(
        process.env,
        githubApi({ token: process.env.GITHUB_TOKEN })
      );
      console.log('Verified the stored CodeQL analysis for this revision.');
    } else {
      console.log(
        `CodeQL result gate: ${checkCodeqlResults(process.argv[2] || 'codeql-results')} clean report(s)`
      );
    }
  } catch (error) {
    console.error(quote(error.message));
    process.exitCode = 1;
  }
}
