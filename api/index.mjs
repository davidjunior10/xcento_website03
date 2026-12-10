// Função da Vercel: todos os pedidos que não são ficheiros estáticos chegam aqui (ver vercel.json).
// Os ficheiros de src/ são TypeScript sem passo de compilação: o Node 24 remove os tipos ao carregar.
import { config } from '../src/config.ts';
import { openDb } from '../src/db/index.ts';
import { createApp } from '../src/app.ts';

// A base de dados abre uma vez por instância (em /tmp na Vercel; o catálogo é semeado no arranque).
openDb(config.databasePath, config.databaseUrl);
const app = createApp();

export default function handler(req, res) {
  return app(req, res);
}
