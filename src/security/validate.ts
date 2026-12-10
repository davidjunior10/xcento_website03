// Validação de entradas no servidor, com allowlist de campos.
// Só as chaves declaradas no esquema chegam à aplicação (sem mass assignment).

type StrField = { type: 'string'; min?: number; max: number; pattern?: RegExp; optional?: boolean; multiline?: boolean };
type EmailField = { type: 'email'; optional?: boolean };
type IntField = { type: 'int'; min: number; max: number; optional?: boolean };
type NumField = { type: 'number'; min: number; max: number; optional?: boolean };
type EnumField = { type: 'enum'; values: readonly string[]; optional?: boolean };
type BoolField = { type: 'bool'; optional?: boolean };
type ArrField = { type: 'array'; of: Schema; maxItems: number; optional?: boolean };
export type Field = StrField | EmailField | IntField | NumField | EnumField | BoolField | ArrField;
export type Schema = Record<string, Field>;

export type Result<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

// Caracteres de controlo (excepto \n e \t em campos multilinha) são rejeitados.
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;
const CTRL_SINGLE = /[\u0000-\u001F\u007F‪-‮⁦-⁩]/;
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

export function validate<T = Record<string, unknown>>(input: unknown, schema: Schema): Result<T> {
  const errors: Record<string, string> = {};
  const out: Record<string, unknown> = {};
  const src = (input && typeof input === 'object' && !Array.isArray(input)) ? input as Record<string, unknown> : {};

  for (const [key, f] of Object.entries(schema)) {
    let v = src[key];
    if (v === undefined || v === null || v === '') {
      if (f.optional) { if (f.type === 'string') out[key] = ''; continue; }
      errors[key] = 'Campo obrigatório.';
      continue;
    }
    switch (f.type) {
      case 'string': {
        if (typeof v !== 'string') { errors[key] = 'Valor inválido.'; break; }
        v = v.normalize('NFC').trim();
        const s = v as string;
        if ((f.multiline ? CTRL : CTRL_SINGLE).test(s)) { errors[key] = 'Contém caracteres inválidos.'; break; }
        if (s.length < (f.min ?? (f.optional ? 0 : 1))) { errors[key] = f.min ? `Mínimo de ${f.min} caracteres.` : 'Campo obrigatório.'; break; }
        if (s.length > f.max) { errors[key] = `Máximo de ${f.max} caracteres.`; break; }
        if (f.pattern && !f.pattern.test(s)) { errors[key] = 'Formato inválido.'; break; }
        out[key] = s;
        break;
      }
      case 'email': {
        if (typeof v !== 'string') { errors[key] = 'E-mail inválido.'; break; }
        const s = v.trim().toLowerCase();
        if (s.length > 254 || !EMAIL.test(s) || CTRL_SINGLE.test(s)) { errors[key] = 'Indique um e-mail válido.'; break; }
        out[key] = s;
        break;
      }
      case 'int': {
        const n = typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < f.min || n > f.max) { errors[key] = 'Número inválido.'; break; }
        out[key] = n;
        break;
      }
      case 'number': {
        const n = typeof v === 'string' ? Number(v) : v;
        if (typeof n !== 'number' || !Number.isFinite(n) || n < f.min || n > f.max) { errors[key] = 'Número inválido.'; break; }
        out[key] = n;
        break;
      }
      case 'enum': {
        if (typeof v !== 'string' || !f.values.includes(v)) { errors[key] = 'Opção inválida.'; break; }
        out[key] = v;
        break;
      }
      case 'bool': {
        if (v === true || v === 'true' || v === 'on' || v === '1') out[key] = true;
        else if (v === false || v === 'false' || v === '0') out[key] = false;
        else errors[key] = 'Valor inválido.';
        break;
      }
      case 'array': {
        if (!Array.isArray(v) || v.length > f.maxItems) { errors[key] = 'Lista inválida.'; break; }
        const items: unknown[] = [];
        for (let i = 0; i < v.length; i++) {
          const r = validate(v[i], f.of);
          if (!r.ok) { errors[key] = 'Lista inválida.'; break; }
          items.push(r.data);
        }
        if (!errors[key]) out[key] = items;
        break;
      }
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: out as T };
}

// Telefone angolano: 9 dígitos começados por 9, com ou sem +244 / 00244.
export const PHONE_AO = /^(?:\+?244|00244)?\s?9\d{2}\s?\d{3}\s?\d{3}$/;

export function normalizePhone(p: string): string {
  const digits = p.replace(/\D/g, '').replace(/^(00)?244/, '');
  return `+244 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

// Palavra-passe: 12 a 128 caracteres, todos os caracteres permitidos.
export const PASSWORD_FIELD: StrField = { type: 'string', min: 12, max: 128 };

export const PROVINCES = [
  'Bengo', 'Benguela', 'Bié', 'Cabinda', 'Cuando', 'Cuanza Norte', 'Cuanza Sul', 'Cubango', 'Cunene',
  'Huambo', 'Huíla', 'Icolo e Bengo', 'Luanda', 'Lunda Norte', 'Lunda Sul', 'Malanje', 'Moxico',
  'Moxico Leste', 'Namibe', 'Uíge', 'Zaire',
] as const;

/** Redireccionamento interno seguro: só caminhos relativos de um "/" (bloqueia //, /\ e esquemas). */
export function safeNext(next: unknown, fallback = '/conta'): string {
  if (typeof next !== 'string' || next.length > 200) return fallback;
  if (!/^\/(?![\/\\])[A-Za-z0-9\-._~\/?=&%]*$/.test(next)) return fallback;
  return next;
}
