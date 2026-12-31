'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(
  path.join(root, '.github', 'workflows', 'deploy-salary-live-firebase.yml'),
  'utf8'
);
const packageJson = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8')
);

const eventBlock = workflow.match(/^on:\s*\n([\s\S]*?)^permissions:/m)?.[1] || '';
assert.match(eventBlock, /^\s{2}workflow_dispatch:/m,
  'Production deployment must be manually dispatched.');
assert.doesNotMatch(eventBlock, /^\s{2}push:/m,
  'A push event must never trigger production deployment.');
assert.doesNotMatch(eventBlock, /^\s{2}pull_request:/m,
  'A pull request must never trigger production deployment.');

assert.match(
  eventBlock,
  /confirm_production_deploy:\s*\n(?:[ \t]+.*\n)*?[ \t]+required:\s*true[\s\S]*?[ \t]+type:\s*boolean[\s\S]*?[ \t]+default:\s*false/,
  'Manual deployment must require an explicit Boolean confirmation defaulting to false.'
);

const jobGuard = workflow.match(/^\s{4}if:\s*(.+)$/m)?.[1] || '';
assert.match(jobGuard, /github\.ref\s*==\s*'refs\/heads\/main'/);
assert.match(jobGuard, /github\.event_name\s*==\s*'workflow_dispatch'/);
assert.match(jobGuard, /inputs\.confirm_production_deploy\s*==\s*true/);
assert.doesNotMatch(jobGuard, /github\.event_name\s*==\s*'push'/);

assert.equal(
  packageJson.scripts['test:salary-live-deploy-gate'],
  'node scripts/test-salary-live-deploy-gate.js'
);
assert.match(workflow, /run:\s*npm run test:salary-live-deploy-gate/,
  'The deployment workflow must validate its own safety gate before authentication.');

const deployCommands = workflow.match(/firebase deploy[^\n]*/g) || [];
assert.equal(deployCommands.length, 1,
  'Exactly one explicit Firebase deployment command must be present.');
assert.match(deployCommands[0], /--only firestore:rules,hosting:admin/);
assert.match(deployCommands[0], /--project railway-salary-calculato-1fd86/);
assert.doesNotMatch(deployCommands[0], /functions:|hosting:public|hosting:employee/);

console.log('PASS: production deployment is workflow_dispatch only.');
console.log('PASS: explicit Boolean confirmation is required and defaults to false.');
console.log('PASS: the job is restricted to the main branch and confirmed manual dispatch.');
console.log('PASS: only Firestore Rules and Admin Hosting can be deployed.');
console.log('PASS: the workflow runs this safety regression before using deployment credentials.');
