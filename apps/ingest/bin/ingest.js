#!/usr/bin/env node
// @ts-check
import { runCli } from '../src/cli.js';

process.exitCode = runCli(process.argv.slice(2), {
  out: (s) => console.log(s),
  err: (s) => console.error(s),
});
