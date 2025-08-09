import type { ExecutionResult } from './codegen/ExecutionResult.js';
import { UserInput } from './codegen/UserInput.js';
import type { ExploreConfigType } from './config.js';
import { explore } from './explorer.js';
import logger from './logger.js';

export async function exploreFromFile(config: ExploreConfigType) {
  const results: ExecutionResult[] = [];

  for (const testContext of config.testContexts) {
    const baseUrl = testContext.baseUrl ?? config.baseUrl;

    logger.info(`Exploring scenario "${testContext.scenario}" at URL "${baseUrl}"`);

    const result = await explore(
      config.maxAttempts,
      testContext.scenario,
      baseUrl,
      [...config.inputs, ...testContext.inputs].map((input) =>
        UserInput.of(input.key, input.value, input.description ?? ''),
      ),
      config.apiKey,
      [...config.domainContext, ...testContext.domainContext],
      testContext.precondition ?? '',
      {
        ...config.browserOptions,
        ...testContext.browserOptions,
      },
      testContext.expectation,
      testContext.steps,
    );

    results.push(result);
  }

  return results;
}
