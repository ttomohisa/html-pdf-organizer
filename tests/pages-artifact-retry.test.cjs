'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/deploy-pages.yml'), 'utf8');
const steps = workflow.split(/^      - /m);
function actionInput(action, key) {
  const step = steps.find(s => s.includes('uses: ' + action + '@'));
  assert.ok(step, 'missing ' + action);
  const match = step.match(new RegExp('^          ' + key + ': (.+)$', 'm'));
  assert.ok(match, action + ' must set ' + key);
  return match[1].trim();
}

test('a deploy-only retry reuses the build; a full retry replaces it', () => {
  const name = actionInput('actions/upload-artifact', 'name');
  assert.equal(name, 'pages-build'); // independent of which job is retried
  assert.equal(actionInput('actions/download-artifact', 'name'), name);
  assert.equal(actionInput('actions/upload-artifact', 'overwrite'), 'true');
});

test('the Pages deployment selects the upload from the same attempt, not an earlier one', () => {
  const name = actionInput('actions/upload-pages-artifact', 'name');
  assert.equal(name, '${{ env.PAGES_ARTIFACT }}');
  assert.equal(actionInput('actions/deploy-pages', 'artifact_name'), name);
  const deployJob = workflow.split(/^  deploy:\s*$/m)[1];
  assert.match(deployJob, /^      PAGES_ARTIFACT: github-pages-\$\{\{ github\.run_attempt \}\}$/m);
});
