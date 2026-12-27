#!/usr/bin/env node

try {
  require('../src/index.js');
} catch (error) {
  // Surface configuration errors raised while initializing the CLI.
  console.error(`✗ ${error.message}`);
  process.exitCode = 1;
}
