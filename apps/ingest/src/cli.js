// @ts-check

/** Jobs from spec §3.10, with the milestone that implements each. */
export const PLANNED_JOBS = Object.freeze({
  'refresh-instruments': 4,
  'resolve-entities': 4,
  'fetch-prices': 4,
  'fetch-esef': 5,
  'derive-facts': 5,
  'recompute-metrics': 6,
  'poll-press-releases': 7,
  'extract-interim': 7,
  'fetch-fi-insider': 9,
  'fetch-fi-shorts': 9,
  'calibrate-bands': 6,
  'data-quality-report': 8,
  backup: 3,
});

const HELP = `Usage: ingest <command> [options]

Commands:
  run <job> [--entity <lei|ticker>] [--since <date>]   Run one job
  backfill --universe main-market                      Initial load (resumable)
  reprocess --concept <id> | --document <sha256>       Re-derive facts
  jobs                                                 List jobs and their milestone
  help                                                 Show this help

No jobs are implemented yet. The first ones arrive in Milestone 3 (backup) and Milestone 4 (instruments, entities, prices).`;

/**
 * Minimal CLI entry point. Returns the process exit code.
 * @param {string[]} argv  arguments after the script name
 * @param {{ out: (s: string) => void, err: (s: string) => void }} io
 * @returns {number}
 */
export function runCli(argv, io) {
  const [command, ...rest] = argv;
  switch (command) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      io.out(HELP);
      return 0;
    case 'jobs':
      for (const [job, milestone] of Object.entries(PLANNED_JOBS))
        io.out(`${job.padEnd(22)} Milestone ${milestone}`);
      return 0;
    case 'run': {
      const job = rest[0];
      if (!job) {
        io.err('Missing job name. Try: ingest jobs');
        return 2;
      }
      if (!(job in PLANNED_JOBS)) {
        io.err(`Unknown job "${job}". Try: ingest jobs`);
        return 2;
      }
      io.err(
        `Job "${job}" is not implemented yet (Milestone ${PLANNED_JOBS[/** @type {keyof typeof PLANNED_JOBS} */ (job)]}).`,
      );
      return 3;
    }
    case 'backfill':
    case 'reprocess':
      io.err(`"${command}" is not implemented yet (Milestone 4+).`);
      return 3;
    default:
      io.err(`Unknown command "${command}".\n\n${HELP}`);
      return 2;
  }
}
