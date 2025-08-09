import { type Content, FinishReason, type GenerateContentResponse, type Part } from '@google/genai';
import logger from '../../logger.js';
import type { MessageAdaptor } from '../interface/MessageAdaptor.js';
import {
  type AssistantMessage,
  TextAssistantMessage,
  ToolUseAssistantMessage,
} from '../message/assistant/AssistantMessage.js';
import { LLMResponse } from '../message/assistant/LLMResponse.js';
import { ToolUse } from '../message/assistant/ToolUse.js';
import { AssistantMessageType } from '../message/types/AssistantMessageType.js';
import type { ConversationMessage } from '../message/types/ConversationMessage.js';
import { UserMessageType } from '../message/types/UserMessageType.js';
import { BaseUserMessage, type UserMessage } from '../message/user/UserMessage.js';

export class GeminiAdapter implements MessageAdaptor<Content[], GenerateContentResponse> {
  private readonly modelParts = new WeakMap<AssistantMessage, Part>();

  toResponse(response: GenerateContentResponse): LLMResponse {
    const id = crypto.randomUUID();

    if (!response.candidates || response.candidates.length === 0) {
      throw new Error('No candidates in response');
    }

    const candidate = response.candidates[0];
    const messages: AssistantMessage[] = [];

    for (const part of candidate.content?.parts ?? []) {
      const call = part.functionCall;
      let message: AssistantMessage;
      if (call?.name) {
        message = new ToolUseAssistantMessage(id, new ToolUse(call.id ?? '', call.args ?? {}, call.name));
      } else if (part.text !== undefined) {
        message = new TextAssistantMessage(id, part.text);
      } else {
        continue;
      }
      this.modelParts.set(message, part);
      messages.push(message);
    }

    if (messages.some((message) => message.isOfType(AssistantMessageType.TOOL_USE))) {
      return LLMResponse.ofToolUse(id, messages, response);
    }

    switch (candidate.finishReason) {
      case FinishReason.STOP:
        logger.info('End of turn reached');
        return LLMResponse.of(id, messages, response);
      case FinishReason.MAX_TOKENS:
        logger.info('Max tokens reached');
        return LLMResponse.ofMaxTokens(id, messages, response);
      default:
        throw new Error(`Unhandled finish reason: ${candidate.finishReason}`);
    }
  }

  toRequest(messages: ConversationMessage[]): Content[] {
    const contents: Content[] = [];
    for (const message of messages) {
      const user = message instanceof BaseUserMessage;
      const role = user ? 'user' : 'model';
      const part = user
        ? this.userMessageToPart(message)
        : (this.modelParts.get(message) ?? this.assistantMessageToPart(message));
      const previous = contents.at(-1);
      if (previous?.role === role && previous.parts) {
        previous.parts.push(part);
      } else {
        contents.push({ role, parts: [part] });
      }
    }
    return contents;
  }

  private userMessageToPart(message: UserMessage): Part {
    if (message.isOfType(UserMessageType.TEXT)) {
      return { text: message.text };
    }

    if (message.isOfType(UserMessageType.TOOL_RESULT)) {
      return {
        functionResponse: {
          id: message.toolResult.id === '' ? undefined : message.toolResult.id,
          name: message.toolResult.name,
          response: message.toolResult.isError
            ? { error: message.toolResult.content }
            : { output: message.toolResult.content },
        },
      };
    }

    throw new Error(`Unhandled user message type: ${message}`);
  }

  private assistantMessageToPart(message: AssistantMessage): Part {
    if (message.isOfType(AssistantMessageType.TEXT)) {
      return { text: message.text };
    }

    if (message.isOfType(AssistantMessageType.TOOL_USE)) {
      return {
        functionCall: {
          id: message.toolUse.id === '' ? undefined : message.toolUse.id,
          name: message.toolUse.name,
          args: message.toolUse.input as Record<string, unknown>,
        },
      };
    }

    if (message.isOfType(AssistantMessageType.THINKING)) {
      return {
        text: message.thinking.text,
        thought: true,
      };
    }

    throw new Error(`Unhandled assistant message type: ${message}`);
  }
}
