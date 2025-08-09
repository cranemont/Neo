const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const path = require('node:path');

const html = readFileSync(path.join(__dirname, 'tasks.html'));

createServer((request, response) => {
  if (request.url !== '/' || request.method !== 'GET') {
    response.writeHead(404).end();
    return;
  }

  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
}).listen(4173, '127.0.0.1', () => {
  console.log('Task list available at http://127.0.0.1:4173/');
});
