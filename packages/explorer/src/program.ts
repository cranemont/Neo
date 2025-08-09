import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InvalidArgumentError, Option, program } from 'commander';
import yaml from 'js-yaml';
import { ExecutionStatus } from './codegen/ExecutionResult.js';
import { UserInput } from './codegen/UserInput.js';
import { BrowserOptions, ExplorerConfig } from './config.js';
import { Evaluator } from './evaluator/Evaluator.js';
import { explore } from './explorer.js';
import { exploreFromFile } from './fileExplorer.js';
import { Gemini } from './llm/google/Gemini.js';
import logger from './logger.js';
import { record } from './record.js';
import { Report } from './reporter/Report.js';

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));

function parseBoolean(value: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new InvalidArgumentError('Expected true or false');
}

program
  .command('record')
  .description('Start Playwright recorder')
  .requiredOption('-u, --url <url>', 'URL to record')
  .option('-o, --output-file [outputFile]', 'Output file path')
  .option('-l, --language <language>', 'Output language (javascript, python, java)', 'playwright-test')
  .option('--headless', 'Run in headless mode', false)
  .action(record);

program
  .command('explore')
  .description('Explore a scenario using the LLM and MCP')
  .requiredOption('-s, --scenario <scenario>', 'scenario to run')
  .requiredOption('-u, --url <baseUrl>', 'base URL to start from')
  .addOption(new Option('-k, --api-key <apiKey>', 'Gemini API key').env('GEMINI_API_KEY').makeOptionMandatory())
  .option('-i, --input [inputs...]', 'user inputs')
  .option('-d, --domain-context [domainContext...]', 'domain context')
  .option('-m, --max-attempts <maxAttempts>', 'maximum number of attempts to reach the final state', '50')
  .option('-p, --precondition [precondition]', 'reserved (precondition scripts are unsupported)')
  .option('-e, --expectation [expectation]', 'expected outcome or result of the test scenario')
  .option('--steps [steps...]', 'ordered steps for the scenario')
  .option('--browser [browser]', 'browser type (chromium, firefox, webkit)', 'chromium')
  .option('--headless [boolean]', 'run in headless mode', parseBoolean, false)
  .option('--traces-dir [dir]', 'directory to save trace files')
  .option('--user-data-dir [dir]', 'browser user data directory')
  .option('--output-dir [dir]', 'directory to save downloaded files')
  .option('--isolated [boolean]', 'enable browser isolation mode', parseBoolean, true)
  .option('--save-trace [boolean]', 'save trace files', parseBoolean, false)
  .option('--storage-state [file]', 'path to storage state')
  .action(async (options) => {
    const inputs = options.input
      ? options.input.map((input) => {
          const [key, value, description] = input.split(',');
          if (!key || !value) throw new Error('Each input needs a key and value separated by a comma');
          return UserInput.of(key, value, description ?? '');
        })
      : [];

    const maxAttempts = ExplorerConfig.shape.maxAttempts.parse(Number(options.maxAttempts));

    logger.info(`Exploring scenario "${options.scenario}" at URL "${options.url}"`);

    const result = await explore(
      maxAttempts,
      options.scenario,
      options.url,
      inputs,
      options.apiKey,
      options.domainContext ?? [],
      options.precondition,
      BrowserOptions.parse({
        browser: options.browser,
        headless: options.headless,
        tracesDir: options.tracesDir,
        userDataDir: options.userDataDir,
        outputDir: options.outputDir,
        isolated: options.isolated,
        saveTrace: options.saveTrace,
        storageState: options.storageState,
      }),
      options.expectation,
      options.steps ?? [],
    );

    if (result.status !== ExecutionStatus.SUCCESS) {
      logger.error(result.description);
      process.exitCode = 1;
    }

    fs.writeFileSync('./test_result.json', JSON.stringify(result.toJSON(), null, 2));
  });

program
  .command('explore-file')
  .description('Explore a scenario using a YAML configuration file')
  .requiredOption('-f, --file <filePath>', 'path to the YAML configuration file')
  .option('--storage-state [file]', 'path to storage state file for authentication (overrides YAML config)')
  .action(async (options) => {
    logger.info(`Exploring scenario from file: ${options.file}`);

    const file = fs.existsSync(options.file) ? options.file : path.resolve(workspaceRoot, options.file);
    const fileContent = fs.readFileSync(file, 'utf8');
    const config = ExplorerConfig.parse(yaml.load(fileContent));
    if (options.storageState) config.browserOptions.storageState = options.storageState;

    const results = await exploreFromFile(config);
    const evaluator = new Evaluator(new Gemini(config.apiKey));
    const completed = results.filter((result) => result.status !== ExecutionStatus.ERROR);
    const evaluated = completed.length ? await evaluator.evaluate(completed) : [];
    const evaluations = new Map(evaluated.map(({ id, evaluationResult }) => [id, evaluationResult]));
    const entries = results.map((executionResult) => ({
      id: executionResult.id,
      executionResult,
      evaluationResult: evaluations.get(executionResult.id),
    }));

    fs.mkdirSync('./report', { recursive: true });
    fs.writeFileSync('./report/result.json', JSON.stringify(entries, null, 2));
    const report = new Report(entries);
    report.exportWithTraces('./report', config.browserOptions.tracesDir);
    for (const result of report.results) {
      logger.info(`${result.scenario}: ${result.status} — ${result.statusDescription}`);
      if (result.status !== 'PASSED') process.exitCode = 1;
    }
  });

program.parseAsync().catch((error: Error) => {
  logger.error(error.message);
  process.exitCode = 1;
});
