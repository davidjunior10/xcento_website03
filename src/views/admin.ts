// Painel de administração: encomendas, produtos e mensagens.
import type { Ctx } from '../http.ts';
import { ORDER_STATUSES, STATUS_LABEL, type OrderView } from '../db/orders.ts';
import type { Product } from '../db/catalog.ts';
import { html, raw, kz, date, type SafeHtml } from './html.ts';
import { diamond } from './icons.ts';
import { layout } from './layout.ts';
import { orderSummaryTable } from './commerce.ts';

function shell(ctx: Ctx, title: string, path: string, inner: SafeHtml): string {
  const body = html`
<section class="adm">
  <header class="adm__head"><h1 class="h-display h-display--sm">${title}</h1>
    <nav class="acc__tabs" aria-label="Administração">
      <a href="/admin" ${path === '/admin' ? raw('aria-current="page"') : ''}>Encomendas</a>
      <a href="/admin/produtos" ${path === '/admin/produtos' ? raw('aria-current="page"') : ''}>Produtos</a>
      <a href="/admin/mensagens" ${path === '/admin/mensagens' ? raw('aria-current="page"') : ''}>Mensagens</a>
    </nav></header>
  ${inner}
</section>`;
  return layout(ctx, { title, description: 'Administração', path, noindex: true, scripts: ['admin'] }, body);
}

export function adminOrdersPage(ctx: Ctx, orders: Omit<OrderView, 'items' | 'events'>[], status: string): string {
  return shell(ctx, 'Encomendas', '/admin', html`
  <nav class="chips" aria-label="Filtrar por estado">
    <a class="chip" href="/admin" ${!status ? raw('aria-current="true"') : ''}>${diamond()}Todas</a>
    ${ORDER_STATUSES.map((s) => html`<a class="chip" href="/admin?estado=${s}" ${status === s ? raw('aria-current="true"') : ''}>${diamond()}${STATUS_LABEL[s]}</a>`)}
  </nav>
  <div class="tablewrap"><table class="atable">
    <thead><tr><th scope="col">Código</th><th scope="col">Data</th><th scope="col">Cliente</th><th scope="col">Província</th><th scope="col">Estado</th><th scope="col">Total</th></tr></thead>
    <tbody>${orders.length ? orders.map((o) => html`<tr>
      <td><a href="/admin/encomendas/${o.code}">${o.code}</a></td><td>${date(o.created_at)}</td>
      <td>${o.customer_name}<br><small>${o.customer_phone}</small></td><td>${o.province}</td>
      <td><span data-status="${o.status}">${STATUS_LABEL[o.status]}</span></td>
      <td>${kz(o.total_cents)}${o.delivery_cents === null ? html`<br><small>+ entrega a definir</small>` : ''}</td></tr>`)
      : html`<tr><td colspan="6">Sem encomendas.</td></tr>`}</tbody>
  </table></div>`);
}

const NEXT: Record<string, string[]> = {
  aguarda_pagamento: ['pago', 'cancelada'], pago: ['em_preparacao', 'cancelada'], em_preparacao: ['enviada', 'cancelada'], enviada: ['entregue'], entregue: [], cancelada: [],
};

export function adminOrderPage(ctx: Ctx, o: OrderView): string {
  return shell(ctx, `Encomenda ${o.code}`, '/admin/encomenda', html`
  <div class="order">
    <div class="order__main">
      <div class="status-line" data-status="${o.status}">${diamond()}<span>Estado: <strong>${STATUS_LABEL[o.status]}</strong> · Pagamento: ${o.payment_method}</span></div>
      ${orderSummaryTable(o)}
      ${NEXT[o.status].length ? html`<form class="adm__act" data-form="/api/admin/orders/${o.code}/status" data-reload novalidate>
        <label class="select select--block"><span>Mudar estado</span><select name="status">${NEXT[o.status].map((s) => html`<option value="${s}">${STATUS_LABEL[s as keyof typeof STATUS_LABEL]}</option>`)}</select></label>
        <label class="field"><span>Nota interna <em>(opcional)</em></span><input name="note" maxlength="300"></label>
        <p class="form-msg" data-form-msg role="status"></p>
        <button class="btn btn--primary" type="submit">Actualizar estado</button>
      </form>` : ''}
      ${o.status === 'aguarda_pagamento' ? html`<form class="adm__act" data-form="/api/admin/orders/${o.code}/delivery" data-reload novalidate>
        <label class="field"><span>Custo de entrega (Kz)</span><input name="amount" inputmode="decimal" required maxlength="12" placeholder="2500,00"></label>
        <p class="form-msg" data-form-msg role="status"></p>
        <button class="btn btn--ghost" type="submit">Definir entrega</button>
      </form>` : ''}
      <ol class="timeline">${o.events.map((e) => html`<li><strong>${STATUS_LABEL[e.status as keyof typeof STATUS_LABEL] ?? e.status}</strong><span>${date(e.created_at)}${e.note ? ` · ${e.note}` : ''}</span></li>`)}</ol>
    </div>
    <aside class="order__side">
      <h2 class="h-caps">Cliente</h2><p>${o.customer_name}<br><a href="tel:${o.customer_phone.replace(/\s/g, '')}">${o.customer_phone}</a><br>${o.customer_email}</p>
      <h2 class="h-caps">Morada</h2><p>${o.street}${o.neighborhood ? html`, ${o.neighborhood}` : ''}<br>${o.municipality}, ${o.province}${o.reference ? html`<br>Ref.: ${o.reference}` : ''}</p>
      ${o.notes ? html`<h2 class="h-caps">Notas</h2><p>${o.notes}</p>` : ''}
    </aside>
  </div>`);
}

export function adminProductsPage(ctx: Ctx, products: Product[]): string {
  return shell(ctx, 'Produtos', '/admin/produtos', html`
  <p class="note">Valores em kwanzas. Deixe o stock vazio para não controlar stock online (o cliente vê “disponível para encomenda”).</p>
  <div class="tablewrap"><table class="atable atable--stack">
    <thead><tr><th scope="col">Produto</th><th scope="col">Preço (Kz)</th><th scope="col">Promoção (Kz)</th><th scope="col">Stock</th><th scope="col">Activo</th><th scope="col"><span class="sr">Acções</span></th></tr></thead>
    <tbody>${products.map((p) => html`<tr>
      <td><a href="/produto/${p.slug}">${p.name}</a><br><small>${p.volume_ml} ml</small></td>
      <td colspan="5"><form class="adm__row" data-form="/api/admin/products/${p.id}" data-method="PUT" novalidate>
        <label><span class="adm__lab">Preço (Kz)</span><input name="price" inputmode="decimal" required maxlength="12" value="${(p.price_cents / 100).toFixed(2).replace('.', ',')}"></label>
        <label><span class="adm__lab">Promoção (Kz)</span><input name="promo" inputmode="decimal" maxlength="12" value="${p.promo_price_cents !== null ? (p.promo_price_cents / 100).toFixed(2).replace('.', ',') : ''}"></label>
        <label><span class="adm__lab">Stock</span><input name="stock" inputmode="numeric" maxlength="6" value="${p.stock ?? ''}"></label>
        <label class="check"><input type="checkbox" name="active" value="1" ${p.active ? raw('checked') : ''}><span class="adm__lab">Activo</span></label>
        <button class="btn btn--ghost" type="submit">Guardar</button>
        <p class="form-msg" data-form-msg role="status"></p>
      </form></td></tr>`)}</tbody>
  </table></div>`);
}

export function adminMessagesPage(ctx: Ctx, msgs: { id: string; name: string; email: string; phone: string; subject: string; message: string; created_at: string }[]): string {
  return shell(ctx, 'Mensagens', '/admin/mensagens', html`
  ${msgs.length ? html`<ul class="msgs">${msgs.map((m) => html`<li><p><strong>${m.subject}</strong> · ${date(m.created_at)}</p><p>${m.name} · ${m.email}${m.phone ? ` · ${m.phone}` : ''}</p><p class="msgs__body">${m.message}</p></li>`)}</ul>` : html`<p class="empty">Sem mensagens.</p>`}`);
}
