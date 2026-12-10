// Área de cliente: entrada, registo, recuperação, perfil, encomendas, moradas.
import type { Ctx } from '../http.ts';
import { STATUS_LABEL, type OrderView } from '../db/orders.ts';
import { PROVINCES } from '../security/validate.ts';
import { html, raw, kz, date, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';
import { layout, readOnlyNotice } from './layout.ts';

function authShell(ctx: Ctx, title: string, path: string, inner: SafeHtml): string {
  const body = html`
<section class="auth">
  <div class="auth__art" aria-hidden="true"><img src="/assets/products/transparent/black-bonsoir.webp" alt="" width="450" height="660" decoding="async"></div>
  <div class="auth__card">${readOnlyNotice()}${inner}</div>
</section>`;
  return layout(ctx, { title, description: 'Área de cliente Xcento Aromas.', path, noindex: true, bodyClass: 'counter' }, body);
}

function input(name: string, label: string, type: string, auto: string, opts: { max?: number; min?: number; hint?: string } = {}): SafeHtml {
  return html`<label class="field"><span>${label}</span>
    <input name="${name}" type="${type}" autocomplete="${auto}" required maxlength="${opts.max ?? 254}" ${opts.min ? html`minlength="${opts.min}"` : ''}>
    ${opts.hint ? html`<small>${opts.hint}</small>` : ''}<b class="field__err" data-err="${name}"></b></label>`;
}

export function loginPage(ctx: Ctx, next: string): string {
  return authShell(ctx, 'Entrar', '/conta/entrar', html`
    <h1 class="h-display h-display--sm">Entrar</h1>
    <form data-form="/api/auth/login" data-next="${next}" novalidate>
      ${input('email', 'E-mail', 'email', 'username')}
      ${input('password', 'Palavra-passe', 'password', 'current-password', { max: 128 })}
      <p class="form-msg" data-form-msg role="alert"></p>
      <button class="btn btn--primary btn--block" type="submit">Entrar</button>
    </form>
    <p class="auth__links"><a href="/conta/recuperar">Esqueceu-se da palavra-passe?</a></p>
    <p class="auth__alt">Ainda não tem conta? <a href="/conta/registo${next !== '/conta' ? `?next=${encodeURIComponent(next)}` : ''}">Criar conta</a></p>`);
}

export function registerPage(ctx: Ctx, next: string): string {
  return authShell(ctx, 'Criar conta', '/conta/registo', html`
    <h1 class="h-display h-display--sm">Criar conta</h1>
    <p class="auth__lede">Acompanhe as suas encomendas e guarde moradas e favoritos.</p>
    <form data-form="/api/auth/register" data-next="${next}" novalidate>
      ${input('name', 'Nome completo', 'text', 'name', { max: 100 })}
      ${input('email', 'E-mail', 'email', 'email')}
      <label class="field"><span>Telemóvel <em>(opcional)</em></span><input name="phone" type="tel" autocomplete="tel" maxlength="20" inputmode="tel"><b class="field__err" data-err="phone"></b></label>
      ${input('password', 'Palavra-passe', 'password', 'new-password', { max: 128, min: 12, hint: 'Pelo menos 12 caracteres. Uma frase fácil de lembrar funciona bem.' })}
      <label class="check"><input type="checkbox" name="terms" value="1" required><span>Aceito os <a href="/termos" target="_blank">termos</a> e a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
      <b class="field__err" data-err="terms"></b>
      <p class="form-msg" data-form-msg role="alert"></p>
      <button class="btn btn--primary btn--block" type="submit">Criar conta</button>
    </form>
    <p class="auth__alt">Já tem conta? <a href="/conta/entrar">Entrar</a></p>`);
}

export function forgotPage(ctx: Ctx): string {
  return authShell(ctx, 'Recuperar palavra-passe', '/conta/recuperar', html`
    <h1 class="h-display h-display--sm">Recuperar acesso</h1>
    <p class="auth__lede">Indique o e-mail da conta. Se existir, enviamos uma ligação válida durante 30 minutos.</p>
    <form data-form="/api/auth/forgot" novalidate>
      ${input('email', 'E-mail', 'email', 'email')}
      <p class="form-msg" data-form-msg role="status"></p>
      <button class="btn btn--primary btn--block" type="submit">Enviar ligação</button>
    </form>
    <p class="auth__alt"><a href="/conta/entrar">Voltar a entrar</a></p>`);
}

export function resetPage(ctx: Ctx, token: string): string {
  return authShell(ctx, 'Nova palavra-passe', '/conta/redefinir', html`
    <h1 class="h-display h-display--sm">Nova palavra-passe</h1>
    <form data-form="/api/auth/reset" data-next="/conta/entrar" novalidate>
      <input type="hidden" name="token" value="${token}">
      ${input('password', 'Nova palavra-passe', 'password', 'new-password', { max: 128, min: 12, hint: 'Pelo menos 12 caracteres.' })}
      <p class="form-msg" data-form-msg role="alert"></p>
      <button class="btn btn--primary btn--block" type="submit">Guardar</button>
    </form>`);
}

const TABS = [
  { href: '/conta', label: 'Resumo', icon: 'user' },
  { href: '/conta/encomendas', label: 'Encomendas', icon: 'bag' },
  { href: '/conta/moradas', label: 'Moradas', icon: 'pin' },
  { href: '/favoritos', label: 'Favoritos', icon: 'heart' },
];

function accountShell(ctx: Ctx, title: string, path: string, inner: SafeHtml): string {
  const body = html`
<section class="acc">
  <header class="acc__head">
    <p class="acc__hi">Olá, ${ctx.user!.name.split(' ')[0]}</p>
    <h1 class="h-display h-display--sm">${title}</h1>
  </header>
  <nav class="acc__tabs" aria-label="Conta">
    ${TABS.map((t) => html`<a href="${t.href}" ${ctx.path === t.href ? raw('aria-current="page"') : ''}>${icon(t.icon)}<span>${t.label}</span></a>`)}
    ${ctx.user!.role === 'admin' ? html`<a href="/admin">${icon('store')}<span>Administração</span></a>` : ''}
    <button type="button" data-logout>${icon('logout')}<span>Sair</span></button>
  </nav>
  <div class="acc__body">${inner}</div>
</section>`;
  return layout(ctx, { title, description: 'A sua conta Xcento Aromas.', path, noindex: true }, body);
}

function ordersList(orders: Omit<OrderView, 'items' | 'events'>[]): SafeHtml {
  if (!orders.length) return html`<div class="empty"><p>Ainda não tem encomendas.</p><a class="btn btn--primary" href="/loja">Ver a colecção</a></div>`;
  return html`<ul class="olist">${orders.map((o) => html`<li>
    <a href="/conta/encomendas/${o.code}">
      <span class="olist__code">${o.code}</span>
      <span class="olist__date">${date(o.created_at)}</span>
      <span class="olist__st" data-status="${o.status}">${diamond()}${STATUS_LABEL[o.status]}</span>
      <span class="olist__total">${kz(o.total_cents)}</span>
      ${icon('arrow')}
    </a></li>`)}</ul>`;
}

export function dashboardPage(ctx: Ctx, orders: Omit<OrderView, 'items' | 'events'>[]): string {
  const u = ctx.user!;
  return accountShell(ctx, 'A minha conta', '/conta', html`
    <div class="acc__grid">
      <section aria-labelledby="recent-h"><h2 id="recent-h" class="h-caps">Encomendas recentes</h2>${ordersList(orders.slice(0, 3))}</section>
      <section aria-labelledby="prof-h">
        <h2 id="prof-h" class="h-caps">Perfil</h2>
        <form data-form="/api/account/profile" data-method="PUT" novalidate>
          <label class="field"><span>Nome</span><input name="name" autocomplete="name" required maxlength="100" value="${u.name}"><b class="field__err" data-err="name"></b></label>
          <label class="field"><span>Telemóvel</span><input name="phone" type="tel" autocomplete="tel" maxlength="20" value="${u.phone}"><b class="field__err" data-err="phone"></b></label>
          <p class="field field--ro"><span>E-mail</span><span>${u.email}</span></p>
          <p class="form-msg" data-form-msg role="status"></p>
          <button class="btn btn--ghost" type="submit">Guardar perfil</button>
        </form>
        <h2 class="h-caps">Palavra-passe</h2>
        <form data-form="/api/account/password" data-method="PUT" data-next="/conta/entrar" novalidate>
          <label class="field"><span>Palavra-passe actual</span><input name="current" type="password" autocomplete="current-password" required maxlength="128"><b class="field__err" data-err="current"></b></label>
          <label class="field"><span>Nova palavra-passe</span><input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128"><small>Pelo menos 12 caracteres. Ao alterar, todas as sessões são terminadas.</small><b class="field__err" data-err="password"></b></label>
          <p class="form-msg" data-form-msg role="status"></p>
          <button class="btn btn--ghost" type="submit">Alterar palavra-passe</button>
        </form>
      </section>
    </div>`);
}

export function ordersPage(ctx: Ctx, orders: Omit<OrderView, 'items' | 'events'>[]): string {
  return accountShell(ctx, 'Encomendas', '/conta/encomendas', ordersList(orders));
}

export function addressesPage(ctx: Ctx, addresses: { id: string; label: string; recipient: string; phone: string; province: string; municipality: string; neighborhood: string; street: string; reference: string }[]): string {
  return accountShell(ctx, 'Moradas', '/conta/moradas', html`
    ${addresses.length ? html`<ul class="addr">${addresses.map((a) => html`<li>
      <p><strong>${a.label || 'Morada'}</strong><br>${a.recipient} · ${a.phone}<br>${a.street}${a.neighborhood ? html`, ${a.neighborhood}` : ''}<br>${a.municipality}, ${a.province}${a.reference ? html`<br><small>Ref.: ${a.reference}</small>` : ''}</p>
      <button class="btn btn--ghost" type="button" data-del-address="${a.id}">${icon('trash')}<span>Remover</span></button>
    </li>`)}</ul>` : html`<p class="empty">Ainda não guardou moradas.</p>`}
    ${addresses.length < 5 ? html`<details class="addr__new" ${addresses.length ? '' : raw('open')}>
      <summary class="btn btn--ghost">${icon('plus')}<span>Adicionar morada</span></summary>
      <form data-form="/api/account/addresses" data-reload novalidate>
        <div class="row2">
          <label class="field"><span>Nome da morada <em>(opcional)</em></span><input name="label" maxlength="40" placeholder="Casa, escritório…"></label>
          <label class="field"><span>Destinatário</span><input name="recipient" required maxlength="100" autocomplete="name"><b class="field__err" data-err="recipient"></b></label>
        </div>
        <div class="row2">
          <label class="field"><span>Telemóvel</span><input name="phone" type="tel" required maxlength="20" autocomplete="tel"><b class="field__err" data-err="phone"></b></label>
          <label class="select select--block"><span>Província</span><select name="province" required>${PROVINCES.map((p) => html`<option ${p === 'Luanda' ? raw('selected') : ''}>${p}</option>`)}</select></label>
        </div>
        <div class="row2">
          <label class="field"><span>Município</span><input name="municipality" required maxlength="80"><b class="field__err" data-err="municipality"></b></label>
          <label class="field"><span>Bairro <em>(opcional)</em></span><input name="neighborhood" maxlength="80"></label>
        </div>
        <label class="field"><span>Rua, número, casa</span><input name="street" required maxlength="160" autocomplete="street-address"><b class="field__err" data-err="street"></b></label>
        <label class="field"><span>Ponto de referência <em>(opcional)</em></span><input name="reference" maxlength="160"></label>
        <p class="form-msg" data-form-msg role="status"></p>
        <button class="btn btn--primary" type="submit">Guardar morada</button>
      </form>
    </details>` : html`<p class="note">Pode guardar até 5 moradas.</p>`}`);
}
