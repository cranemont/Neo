import { ExecutionContext } from './codegen/ExecutionContext.js';
import { ExecutionResult } from './codegen/ExecutionResult.js';
import { PlaywrightCodegen } from './codegen/PlaywrightCodegen.js';
import type { UserInput } from './codegen/UserInput.js';
import type { BrowserOptionsType } from './config.js';
import { Gemini } from './llm/google/Gemini.js';
import { PlaywrightMcpClient } from './mcp/playwright-mcp/PlaywrightMcpClient.js';

export async function explore(
  maxAttempts: number,
  scenario: string,
  baseUrl: string,
  inputs: UserInput[],
  apiKey: string,
  domainContext: string[],
  precondition: string,
  browserOptions: BrowserOptionsType,
  expectation?: string,
  steps?: string[],
) {
  const context = ExecutionContext.init(scenario, baseUrl, inputs, domainContext, expectation, steps);
  let playwrightMcpClient: PlaywrightMcpClient | undefined;

  try {
    if (precondition) throw new Error('Precondition scripts are unsupported. Use a storage state file instead.');
    const llmClient = new Gemini(apiKey);

    playwrightMcpClient = new PlaywrightMcpClient(browserOptions, context.id);
    await playwrightMcpClient.connect();

    const codegen = new PlaywrightCodegen(llmClient, playwrightMcpClient);
    return await codegen.generate(context, maxAttempts);
  } catch (e) {
    return ExecutionResult.ofError(context.id, context, e instanceof Error ? e.message : 'Exploration failed');
  } finally {
    await playwrightMcpClient?.close();
  }
}
