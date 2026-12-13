# config/

Versioned configuration read by the apps (spec §2.2). Files arrive with the milestones that use them:

| Path                                                         | Purpose                                                        | Milestone |
| ------------------------------------------------------------ | -------------------------------------------------------------- | --------- |
| `thresholds.json`                                            | Default signal bands per metric                                | 1         |
| `taxonomy.json`, `sector-overrides.json`                     | ~12 sectors / ~60 branches; reviewed per-LEI overrides         | 4         |
| `concept-map/ifrs.json`, `concept-map/overrides/<lei>.json`  | ESEF → canonical concept mapping                               | 5         |
| `ir-feeds.json`                                              | Fallback press-release feeds                                   | 7         |
| `annual-report-headings.json`, `annual-report-registry.json` | Bilingual section headings; PDF registry                       | 10        |
| `prompts/*.txt`                                              | Versioned LLM prompts (changing one means bumping its version) | 7+        |

No secrets here: those live only in server-side environment variables.
