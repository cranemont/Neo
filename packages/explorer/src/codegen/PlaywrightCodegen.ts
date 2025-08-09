import type { LLMClient } from '../llm/LLMClient.js';
import { QueryContext } from '../llm/QueryContext.js';
import { AssistantMessageType } from '../llm/message/types/AssistantMessageType.js';
import type { ConversationMessage } from '../llm/message/types/ConversationMessage.js';
import { UserMessageType } from '../llm/message/types/UserMessageType.js';
import { ToolResult } from '../llm/message/user/ToolResult.js';
import { BaseUserMessage, TextUserMessage, ToolResultUserMessage } from '../llm/message/user/UserMessage.js';
import { AssertionPrompt } from '../llm/prompt/assertion.js';
import { CODEGEN_PROMPT_V1 } from '../llm/prompt/explorer.js';
import logger from '../logger.js';
import type { MCPClient } from '../mcp/MCPClient.js';
import { PlaywrightToolResultSchema } from '../mcp/playwright-mcp/ResponseSchema.js';
import type { ExecutionContext } from './ExecutionContext.js';
import { ExecutionResult } from './ExecutionResult.js';
import type { UserInput } from './UserInput.js';

export class PlaywrightCodegen {
  constructor(
    private readonly llmClient: LLMClient,
    private readonly mcpClient: MCPClient,
  ) {}

  async generate(context: ExecutionContext, maxAttempts: number): Promise<ExecutionResult> {
    try {
      const codegenPrompt = CODEGEN_PROMPT_V1(
        context.scenario,
        context.baseUrl,
        JSON.stringify(context.userInputs.map((input) => input.keyWithDescription)),
        context.domainContext.join('\n'),
        context.expectation,
        context.steps,
      );

      const tools = await this.mcpClient.listTools();
      const queryContext = new QueryContext([new TextUserMessage(codegenPrompt)], tools);

      for (let attempts = 1; attempts <= maxAttempts; attempts++) {
        logger.info(`Attempt ${attempts} of ${context.scenario}`);

        const response = await this.llmClient.query(queryContext);

        if (response.isEndTurn()) {
          logger.info('End of turn detected, stopping attempts.');

          break;
        }

        for (const message of response.messages) {
          if (!message.isOfType(AssistantMessageType.TOOL_USE)) continue;
          const toolUse = message.toolUse;

          try {
            logger.info(`Calling tool: ${toolUse.name}`);
            const toolResult = await this.mcpClient.callTool(
              toolUse.name,
              this.unmaskSensitiveData(toolUse.input as Record<string, unknown>, context.userInputs),
              PlaywrightToolResultSchema,
            );

            const content = this.maskSensitiveData(toolResult.content, context.userInputs);

            this.removeSnapshotFromPastMessages(queryContext.messages);

            const result = toolResult.isError
              ? ToolResult.error(toolUse, content.map((part) => part.text).join('\n'))
              : ToolResult.success(toolUse, content);
            queryContext.addUserMessage(new ToolResultUserMessage(result));
          } catch (error) {
            logger.warn(`Tool ${toolUse.name} failed`);
            queryContext.addUserMessage(
              new ToolResultUserMessage(
                ToolResult.error(toolUse, this.maskSensitiveData((error as Error).message, context.userInputs)),
              ),
            );
          }
        }
      }

      const lastSnapshot = this.extractLastSnapshotFromMessages(queryContext.messages.toReversed());

      const assertionResult = await this.createAssertion(queryContext.copy(), context.scenario);
      const maskedCode = this.extractCodeFromMessages(queryContext.messages);
      const code = this.unmaskSensitiveData(maskedCode, context.userInputs);

      if (assertionResult.isFulfilled) {
        return ExecutionResult.ofSuccess(
          context.id,
          context,
          assertionResult.explanation,
          code?.split('\n') || [],
          assertionResult.assertion,
          lastSnapshot,
        );
      }

      return ExecutionResult.ofFailure(
        context.id,
        context,
        assertionResult.explanation,
        code?.split('\n') || [],
        assertionResult.assertion,
        lastSnapshot,
      );
    } catch (e) {
      const message = this.maskSensitiveData((e as Error).message, context.userInputs);
      return ExecutionResult.ofError(context.id, context, `Code generation failed: ${message}`);
    }
  }

  private async createAssertion(context: QueryContext, scenario: string) {
    context.addUserMessage(new TextUserMessage(AssertionPrompt.generate(scenario)));

    const response = await this.llmClient.query(context);
    return AssertionPrompt.parseResponse(response.getSerializedLastMessage());
  }

  private extractCodeFromMessages(messages: ConversationMessage[]): string {
    return messages
      .filter((message) => message instanceof ToolResultUserMessage)
      .filter((message) => !message.toolResult.isError)
      .map((message) => {
        const toolResult = message.toolResult as { content: { text: string }[] };
        const code = toolResult.content[0]?.text.match(/```js\n([\s\S]*?)\n```/);
        if (code?.[1]) {
          return code[1].trim();
        }
        return '';
      })
      .join('\n');
  }

  private removeSnapshotFromPastMessages(messages: ConversationMessage[]): ConversationMessage[] {
    return messages.map((message) => {
      if (
        message instanceof BaseUserMessage &&
        message.isOfType(UserMessageType.TOOL_RESULT) &&
        !message.toolResult.isError
      ) {
        const originalToolResult = message.toolResult as { content: { text: string }[] };

        if (!originalToolResult.content[0]) return message;
        originalToolResult.content[0].text = originalToolResult.content[0].text.replace(
          /- Page Snapshot\s*\n```yaml\n[\s\S]*?\n```/g,
          '- Page Snapshot: [REMOVED]',
        );
      }
      return message;
    });
  }

  private extractLastSnapshotFromMessages(messages: ConversationMessage[]): string | undefined {
    for (const message of messages) {
      if (
        message instanceof BaseUserMessage &&
        message.isOfType(UserMessageType.TOOL_RESULT) &&
        !message.toolResult.isError
      ) {
        const toolResult = message.toolResult as { content: { text: string }[] };
        const snapshotMatch = toolResult.content[0]?.text.match(/- Page Snapshot\s*\n```yaml\n([\s\S]*?)\n```/);
        if (snapshotMatch?.[1]) {
          return snapshotMatch[1].trim();
        }
      }
    }
    return undefined;
  }

  private maskSensitiveData<T>(source: T, inputs: UserInput[]): T {
    return this.processSensitiveData(source, inputs, 'mask');
  }

  private unmaskSensitiveData<T>(source: T, inputs: UserInput[]): T {
    return this.processSensitiveData(source, inputs, 'unmask');
  }

  private processSensitiveData(source: unknown, inputs: UserInput[], operation: 'mask' | 'unmask') {
    if (source === null || source === undefined) {
      return source;
    }

    if (typeof source === 'string') {
      let result = source;
      for (const input of inputs) {
        result = operation === 'mask' ? input.mask(result) : input.unmask(result);
      }
      return result;
    }

    if (typeof source === 'number' || typeof source === 'boolean') {
      return source;
    }

    if (Array.isArray(source)) {
      return source.map((item) => this.processSensitiveData(item, inputs, operation));
    }

    if (typeof source === 'object') {
      const result: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(source)) {
        const processedKey = this.processSensitiveData(key, inputs, operation);
        result[processedKey] = this.processSensitiveData(value, inputs, operation);
      }
      return result;
    }

    return source;
  }
}
