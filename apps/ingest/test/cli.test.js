import { describe, it, expect } from 'vitest';
import { runCli, PLANNED_JOBS } from '../src/cli.js';

function run(...argv) {
  const out = [];
  const err = [];
  const code = runCli(argv, { out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('ingest CLI', () => {
  it.each([[], ['help'], ['--help'], ['-h']])('shows help for %j', (...argv) => {
    const r = run(...argv);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^Usage: ingest/);
  });

  it('lists every job from spec §3.10', () => {
    const r = run('jobs');
    expect(r.code).toBe(0);
    for (const job of Object.keys(PLANNED_JOBS)) expect(r.out).toContain(job);
    expect(Object.keys(PLANNED_JOBS)).toHaveLength(13);
  });

  it('rejects missing and unknown jobs with exit code 2', () => {
    expect(run('run').code).toBe(2);
    expect(run('run', 'nope')).toMatchObject({ code: 2, err: expect.stringContaining('Unknown job') });
  });

  it('reports planned jobs and commands as not implemented (exit 3)', () => {
    expect(run('run', 'fetch-esef')).toMatchObject({ code: 3, err: expect.stringContaining('Milestone 5') });
    expect(run('backfill', '--universe', 'main-market').code).toBe(3);
    expect(run('reprocess').code).toBe(3);
  });

  it('rejects unknown commands', () => {
    expect(run('frobnicate')).toMatchObject({ code: 2, err: expect.stringContaining('Unknown command') });
  });
});
