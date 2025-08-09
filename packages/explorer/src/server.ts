import { createHTTPServer } from '@trpc/server/adapters/standalone';
import logger from './logger.js';
import { appRouter } from './router.js';

const server = createHTTPServer({
  router: appRouter,
});

server.listen(3000, '127.0.0.1');
logger.info('Explorer server started on port 3000');
