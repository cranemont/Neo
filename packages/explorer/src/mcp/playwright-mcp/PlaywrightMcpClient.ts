import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { BrowserOptionsType } from '../../config.js';
import { MCPClient } from '../MCPClient.js';

export class PlaywrightMcpClient extends MCPClient {
  private args = [fileURLToPath(new URL('../../../../playwright-mcp/dist/server.js', import.meta.url))];

  constructor(browserOptions: BrowserOptionsType, contextId: string) {
    super(new Client({ name: 'playwright-codegen', version: '1.0.0' }));

    if (browserOptions.browser) {
      this.args.push('--browser', browserOptions.browser);
    }
    if (browserOptions.headless !== undefined) {
      this.args.push('--headless', browserOptions.headless.toString());
    }
    if (browserOptions.tracesDir && browserOptions.saveTrace) {
      this.args.push('--traces-dir', `${browserOptions.tracesDir}/${contextId}`);
    }
    if (browserOptions.userDataDir) {
      this.args.push('--user-data-dir', `${browserOptions.userDataDir}/${contextId}`);
    }
    if (browserOptions.outputDir) {
      this.args.push('--output-dir', `${browserOptions.outputDir}/${contextId}`);
    }
    if (browserOptions.isolated !== undefined) {
      this.args.push('--isolated', browserOptions.isolated.toString());
    }
    if (browserOptions.saveTrace !== undefined) {
      this.args.push('--save-trace', browserOptions.saveTrace.toString());
    }
    if (browserOptions.storageState) {
      this.args.push('--storage-state', browserOptions.storageState);
    }

    this.args.push('--original-cwd', fileURLToPath(new URL('../../../../../', import.meta.url)));
  }

  override async connect() {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: this.args,
    });

    await super.connect(transport);
  }
}
