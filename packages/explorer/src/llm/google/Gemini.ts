import { type Content, type GenerateContentResponse, GoogleGenAI, type Schema, Type } from '@google/genai';
import { z } from 'zod';
import logger from '../../logger.js';
import { LLMClient } from '../LLMClient.js';
import type { QueryContext } from '../QueryContext.js';
import type { LLMResponse } from '../message/assistant/LLMResponse.js';
import { LLMResponseType } from '../message/types/LLMResponseType.js';
import { GeminiAdapter } from './GeminiAdapter.js';

export class Gemini extends LLMClient<Content[], GenerateContentResponse> {
  private _client: GoogleGenAI;
  private _maxRetries = 5;

  constructor(
    readonly apiKey: string,
    readonly model = process.env.GEMINI_MODEL || 'gemini-flash-latest',
  ) {
    super(new GeminiAdapter());
    this._client = new GoogleGenAI({ apiKey });
  }

  async query(context: QueryContext, responseSchema?: z.ZodType, retries = this._maxRetries): Promise<LLMResponse> {
    try {
      logger.info('calling gemini...');
      const response = await this._client.models
        .generateContent({
          model: this.model,
          contents: this.adapter.toRequest(context.messages),
          config: {
            abortSignal: AbortSignal.timeout(60_000),
            responseMimeType: responseSchema ? 'application/json' : 'text/plain',
            responseSchema: responseSchema
              ? {
                  type: Type.OBJECT,
                  properties: responseSchema instanceof z.ZodObject ? responseSchema.shape : {},
                }
              : undefined,
            temperature: 0,
            tools: context.tools.length
              ? [
                  {
                    functionDeclarations: context.tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      parameters: tool.inputSchema as Schema,
                    })),
                  },
                ]
              : undefined,
          },
        })
        .then((res) => this.adapter.toResponse(res));

      context.addLLMResponse(response);

      if (response.type === LLMResponseType.MAX_TOKENS) {
        logger.warn('Max tokens reached, consider increasing the limit');
        return this.retry(context, retries - 1);
      }

      return response;
    } catch (error) {
      if (retries <= 1) {
        const message = error instanceof Error ? error.message : 'Gemini request failed';
        throw new Error(message.replaceAll(this.apiKey, '[redacted]'));
      }
      logger.warn('Gemini request failed, retrying');
      return this.retry(context, retries - 1);
    }
  }
}
