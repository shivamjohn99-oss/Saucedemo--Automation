#!/usr/bin/env node
'use strict';

/** Removes generated artifacts. Only regenerable output is deleted. */

const fs = require('fs');
const path = require('path');
const { paths } = require('../utils/testData');

const targets = [
  // Recreated so relative paths stay valid for the next run.
  { label: 'generated PDFs', dir: paths.generatedPdfs, recreate: true },
  { label: 'failure screenshots', dir: paths.screenshots, recreate: true },
  { label: 'test results', dir: paths.testResults, recreate: false },
  { label: 'HTML report', dir: paths.htmlReport, recreate: false },
  { label: 'failure demonstration evidence', dir: path.join(paths.projectRoot, 'evidence'), recreate: false },
];

for (const target of targets) {
  if (fs.existsSync(target.dir)) {
    fs.rmSync(target.dir, { recursive: true, force: true });
    console.log(`Removed ${target.label}: ${target.dir}`);
  } else {
    console.log(`Nothing to remove for ${target.label}.`);
  }

  if (target.recreate) {
    fs.mkdirSync(target.dir, { recursive: true });
  }
}

console.log('\nClean complete.');
