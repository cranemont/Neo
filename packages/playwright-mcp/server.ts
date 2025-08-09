import fs from 'node:fs';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { type Connection, createConnection } from '@playwright/mcp';
import { program } from 'commander';
import logger from './logger.js';

interface ServerOptions {
  browserName: 'chromium' | 'firefox' | 'webkit';
  headless: boolean;
  tracesDir?: string;
  userDataDir?: string;
  outputDir?: string;
  isolated: boolean;
  saveTrace: boolean;
  storageState?: string;
  originalCwd?: string;
}

export class PlaywrightServer {
  private connection: Connection | null = null;
  private options: ServerOptions;

  constructor(options: ServerOptions) {
    this.options = options;
  }

  async start() {
    logger.info(`Starting Playwright server with options: ${JSON.stringify(this.options)}`);

    try {
      let resolvedStorageState = this.options.storageState;
      if (resolvedStorageState && !path.isAbsolute(resolvedStorageState) && this.options.originalCwd) {
        resolvedStorageState = path.resolve(this.options.originalCwd, resolvedStorageState);
        logger.info(`Resolved storageState path: ${resolvedStorageState}`);
      }

      if (resolvedStorageState) {
        await fs.promises.access(resolvedStorageState, fs.constants.R_OK);
      }

      this.connection = await createConnection({
        browser: {
          browserName: this.options.browserName,
          isolated: this.options.isolated,
          launchOptions: {
            headless: this.options.headless,
            tracesDir: this.options.tracesDir,
          },
          contextOptions: {
            storageState: resolvedStorageState,
          },
          userDataDir: this.options.userDataDir,
        },
        saveTrace: this.options.saveTrace,
        outputDir: this.options.outputDir,
      });

      const transport = new StdioServerTransport();
      await this.connection.server.connect(transport);

      return this.connection;
    } catch (error) {
      logger.error('Error starting Playwright server:', error);
      throw error;
    }
  }

  async stop() {
    if (this.connection) {
      await this.connection.close();
      this.connection = null;
    }
  }
}

program
  .option('-b, --browser <browser>', 'browser type (chromium, firefox, webkit)')
  .option('-h, --headless [boolean]', 'run in headless mode')
  .option('-t, --traces-dir [dir]', 'directory to save trace files')
  .option('-u, --user-data-dir [dir]', 'browser user data directory')
  .option('-o, --output-dir [dir]', 'directory to save downloaded files')
  .option('-i, --isolated [boolean]', 'enable browser isolation mode')
  .option('-s, --save-trace [boolean]', 'save trace files')
  .option('--storage-state [file]', 'path to storage state file')
  .option('--original-cwd [dir]', 'original working directory of the calling process')
  .action(async (options) => {
    const server = new PlaywrightServer({
      browserName: options.browser as 'chromium' | 'firefox' | 'webkit',
      headless: options.headless === 'true',
      tracesDir: options.tracesDir,
      userDataDir: options.userDataDir,
      outputDir: options.outputDir,
      isolated: options.isolated === 'true',
      saveTrace: options.saveTrace === 'true',
      storageState: options.storageState,
      originalCwd: options.originalCwd,
    });

    const cleanup = async (code = 0) => {
      logger.info('Server stopped');
      await server.stop();
      process.exit(code);
    };

    process.on('SIGINT', () => cleanup());
    process.on('SIGTERM', () => cleanup());

    try {
      await server.start();
      logger.info('Server started');
    } catch (error) {
      logger.error('Error starting server:', error);
      await cleanup(1);
    }
  });

program.parse();
