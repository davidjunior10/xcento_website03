// Cria (ou promove) uma conta de administração. Sem palavra-passe por omissão:
// é lida de ADMIN_PASSWORD (ou pedida no terminal) e nunca aparece no registo.
//   ADMIN_EMAIL=gestao@xcento.ao ADMIN_NAME="Gestão Xcento" node tools/create-admin.ts
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { config } from '../src/config.ts';
import { openDb, db, closeDb } from '../src/db/index.ts';
import { hashPassword } from '../src/security/crypto.ts';

const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const name = (process.env.ADMIN_NAME ?? 'Administração Xcento').trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Defina ADMIN_EMAIL com um e-mail válido.');
  process.exit(1);
}
let password = process.env.ADMIN_PASSWORD ?? '';
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  password = await rl.question('Palavra-passe (mínimo 12 caracteres): ');
  rl.close();
}
if (password.length < 12 || password.length > 128) {
  console.error('A palavra-passe tem de ter entre 12 e 128 caracteres.');
  process.exit(1);
}

openDb(config.databasePath, config.databaseUrl);
const hash = await hashPassword(password);
const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', email);
if (existing) {
  await db.run("UPDATE users SET role = 'admin', password_hash = ? WHERE id = ?", hash, existing.id);
  await db.run('DELETE FROM sessions WHERE user_id = ?', existing.id);
  console.log(`Conta ${email} promovida a administração (sessões anteriores terminadas).`);
} else {
  await db.run("INSERT INTO users (id, email, password_hash, name, phone, role) VALUES (?,?,?,?,?,'admin')", randomUUID(), email, hash, name, '');
  console.log(`Conta de administração criada: ${email}`);
}
await closeDb();
