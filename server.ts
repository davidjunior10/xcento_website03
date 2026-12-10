// Ponto de entrada: abre a base de dados (Postgres se DATABASE_URL existir; senão SQLite com migrações) e começa a servir.
import { createServer } from 'node:http';
import { config } from './src/config.ts';
import { openDb } from './src/db/index.ts';
import { createApp } from './src/app.ts';

openDb(config.databasePath, config.databaseUrl);
const server = createServer(createApp());

// Limites de tempo contra ligações lentas (slowloris).
server.headersTimeout = 15_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 5_000;

server.listen(config.port, config.host, () => {
  console.log(`Xcento Aromas em http://${config.host}:${config.port} (${config.isProd ? 'produção' : 'desenvolvimento'})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
}
