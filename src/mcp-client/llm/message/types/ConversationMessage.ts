import type { AssistantMessage } from '../assistant/AssistantMessage.js';
import type { UserMessage } from '../user/UserMessage.js';

export type ConversationMessage = UserMessage | AssistantMessage;
