// Carrinho, favoritos, checkout e confirmação.
import { config } from '../config.ts';
import type { Ctx } from '../http.ts';
import type { PaymentProvider, PaymentInstructions } from '../payments/index.ts';
import { STATUS_LABEL, type OrderView } from '../db/orders.ts';
import { PROVINCES } from '../security/validate.ts';
import { html, raw, kz, date, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';
import { layout, readOnlyNotice } from './layout.ts';

export function cartPage(ctx: Ctx): string {
  const body = html`
<section class="page page--cart">
  <header class="page__head"><h1 class="h-display">Carrinho</h1></header>
  <div class="cart" data-cart-page aria-live="polite">
    <p class="loading">A carregar o carrinho…</p>
  </div>
  <noscript><p class="note">O carrinho precisa de JavaScript activo. Pode também encomendar pelo WhatsApp ${config.contact.phones[0]}.</p></noscript>
</section>`;
  return layout(ctx, { title: 'Carrinho', description: 'O seu carrinho Xcento Aromas.', path: '/carrinho', noindex: true, scripts: ['cart-page'] }, body);
}

export function favoritesPage(ctx: Ctx): string {
  const body = html`
<section class="page">
  <header class="page__head"><h1 class="h-display">Favoritos</h1>
  <p class="page__lede">${ctx.user ? 'Os seus favoritos ficam guardados na sua conta.' : 'Os favoritos ficam guardados neste dispositivo. Entre na sua conta para os guardar em qualquer lado.'}</p></header>
  <div class="grid" data-fav-page aria-live="polite"><p class="loading">A carregar…</p></div>
</section>`;
  return layout(ctx, { title: 'Favoritos', description: 'Os seus aromas favoritos.', path: '/favoritos', noindex: true, scripts: ['favorites-page'] }, body);
}

function field(name: string, label: string, opts: { type?: string; auto?: string; required?: boolean; max?: number; value?: string; hint?: string; inputmode?: string; pattern?: string } = {}): SafeHtml {
  return html`<label class="field">
    <span>${label}${opts.required === false ? html` <em>(opcional)</em>` : ''}</span>
    <input name="${name}" type="${opts.type ?? 'text'}" ${opts.auto ? html`autocomplete="${opts.auto}"` : ''} ${opts.required === false ? '' : raw('required')}
      maxlength="${opts.max ?? 120}" value="${opts.value ?? ''}" ${opts.inputmode ? html`inputmode="${opts.inputmode}"` : ''} ${opts.pattern ? html`pattern="${opts.pattern}"` : ''}>
    ${opts.hint ? html`<small>${opts.hint}</small>` : ''}
    <b class="field__err" data-err="${name}"></b>
  </label>`;
}

export function checkoutPage(ctx: Ctx, providers: PaymentProvider[], addresses: { id: string; label: string; recipient: string; phone: string; province: string; municipality: string; neighborhood: string; street: string; reference: string }[]): string {
  const u = ctx.user;
  const body = html`
<section class="page page--checkout">
  <header class="page__head">
    <nav class="steps" aria-label="Passos"><ol><li><a href="/carrinho">Carrinho</a></li><li aria-current="step">Dados e entrega</li><li>Confirmação</li></ol></nav>
    <h1 class="h-display">Finalizar encomenda</h1>
  </header>

  <div class="co">
    <form class="co__form" data-checkout novalidate>
      ${readOnlyNotice()}
      ${!u ? html`<p class="note">${icon('user')}<span>Já tem conta? <a href="/conta/entrar?next=/checkout">Entre</a> para guardar a encomenda no seu histórico. Pode também continuar sem conta.</span></p>` : ''}

      <fieldset class="co__sec">
        <legend class="h-caps">${diamond()}Os seus dados</legend>
        <div class="row2">
          ${field('name', 'Nome completo', { auto: 'name', max: 100, value: u?.name })}
          ${field('phone', 'Telemóvel', { type: 'tel', auto: 'tel', max: 20, value: u?.phone, inputmode: 'tel', hint: 'Ex.: 923 456 789. Ligamos para confirmar a encomenda.' })}
        </div>
        ${field('email', 'E-mail', { type: 'email', auto: 'email', max: 254, value: u?.email, inputmode: 'email' })}
      </fieldset>

      <fieldset class="co__sec">
        <legend class="h-caps">${diamond()}Entrega</legend>
        ${addresses.length ? html`<label class="select select--block"><span>Usar uma morada guardada</span>
          <select data-saved-address><option value="">Nova morada</option>${addresses.map((a) => html`<option value="${a.id}" data-addr="${JSON.stringify(a)}">${a.label || a.street}, ${a.municipality}</option>`)}</select></label>` : ''}
        <div class="row2">
          <label class="select select--block"><span>Província</span>
            <select name="province" required autocomplete="address-level1">
              <option value="">Escolha</option>
              ${PROVINCES.map((p) => html`<option ${p === 'Luanda' ? raw('selected') : ''}>${p}</option>`)}
            </select><b class="field__err" data-err="province"></b></label>
          ${field('municipality', 'Município', { auto: 'address-level2', max: 80 })}
        </div>
        ${field('neighborhood', 'Bairro', { required: false, max: 80 })}
        ${field('street', 'Rua, número, casa ou apartamento', { auto: 'street-address', max: 160 })}
        ${field('reference', 'Ponto de referência', { required: false, max: 160, hint: 'Ajuda o estafeta: perto de uma escola, de uma bomba de combustível…' })}
        <div class="loc">
          <button class="btn btn--ghost" type="button" data-geo>${icon('pin')}<span>Partilhar a minha localização</span></button>
          <p class="loc__msg" data-geo-msg role="status">Opcional. Usada apenas para a entrega desta encomenda.</p>
          <input type="hidden" name="lat"><input type="hidden" name="lng">
        </div>
        ${u ? html`<label class="check"><input type="checkbox" name="saveAddress" value="1"><span>Guardar esta morada na minha conta</span></label>` : ''}
        <label class="field"><span>Notas para a equipa <em>(opcional)</em></span><textarea name="notes" rows="3" maxlength="500"></textarea></label>
      </fieldset>

      <fieldset class="co__sec">
        <legend class="h-caps">${diamond()}Pagamento</legend>
        ${providers.length ? providers.map((p, i) => html`<label class="pay">
          <input type="radio" name="paymentMethod" value="${p.id}" ${i === 0 ? raw('checked') : ''} required>
          <span class="pay__box">${icon(p.id === 'transferencia' ? 'bank' : 'phone')}<span><strong>${p.label}</strong><small>${p.description}</small></span></span>
        </label>`) : html`<p class="note note--warn">De momento não há métodos de pagamento online disponíveis. Contacte-nos pelo WhatsApp.</p>`}
        <p class="note">${icon('shield')}<span>Não pedimos nem guardamos dados de cartão bancário. A encomenda só fica paga quando a Xcento confirma a recepção do pagamento.</span></p>
      </fieldset>

      <label class="check"><input type="checkbox" name="terms" value="1" required><span>Li e aceito os <a href="/termos" target="_blank">termos e condições</a> e a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
      <b class="field__err" data-err="terms"></b>
      <p class="form-msg" data-form-msg role="alert"></p>
      <button class="btn btn--primary btn--block" type="submit" data-submit ${providers.length ? '' : raw('disabled')}>Confirmar encomenda</button>
      <p class="fine">Ao confirmar, a encomenda fica registada como “a aguardar pagamento”. Nada é cobrado automaticamente.</p>
    </form>

    <aside class="co__sum" aria-labelledby="sum-h">
      <details class="co__fold" data-sum-fold open>
        <summary class="co__foldh"><h2 id="sum-h" class="h-caps">Resumo</h2><span class="co__foldt" data-sum-total></span></summary>
        <div data-summary aria-live="polite"><p class="loading">A calcular…</p></div>
      </details>
    </aside>
  </div>
</section>`;
  return layout(ctx, { title: 'Finalizar encomenda', description: 'Finalize a sua encomenda Xcento Aromas.', path: '/checkout', noindex: true, scripts: ['checkout'] }, body);
}

export function orderSummaryTable(o: OrderView): SafeHtml {
  return html`
<table class="otable">
  <caption class="sr">Produtos da encomenda ${o.code}</caption>
  <thead><tr><th scope="col">Produto</th><th scope="col">Qtd.</th><th scope="col">Valor</th></tr></thead>
  <tbody>${o.items.map((i) => html`<tr><td><a href="/produto/${i.slug}">${i.name}</a>${i.volume_ml ? html` <small>${i.volume_ml} ml</small>` : ''}</td><td>${i.quantity}</td><td>${kz(i.unit_price_cents * i.quantity)}</td></tr>`)}</tbody>
  <tfoot>
    <tr><th scope="row" colspan="2">Subtotal</th><td>${kz(o.subtotal_cents)}</td></tr>
    <tr><th scope="row" colspan="2">Entrega</th><td>${o.delivery_cents === null ? 'A confirmar' : kz(o.delivery_cents)}</td></tr>
    <tr class="otable__total"><th scope="row" colspan="2">Total</th><td>${kz(o.total_cents)}${o.delivery_cents === null ? html`<small> + entrega</small>` : ''}</td></tr>
  </tfoot>
</table>`;
}

export function orderPage(ctx: Ctx, o: OrderView, instructions: PaymentInstructions | null, justCreated: boolean): string {
  const body = html`
<section class="page page--order">
  <header class="page__head">
    ${justCreated ? html`<nav class="steps" aria-label="Passos"><ol><li>Carrinho</li><li>Dados e entrega</li><li aria-current="step">Confirmação</li></ol></nav>` : html`<nav class="crumbs" aria-label="Localização"><ol><li><a href="/conta">Conta</a></li><li><a href="/conta/encomendas">Encomendas</a></li><li aria-current="page">${o.code}</li></ol></nav>`}
    <h1 class="h-display">${justCreated ? 'Encomenda registada' : `Encomenda ${o.code}`}</h1>
    <p class="page__lede">${justCreated ? html`${o.customer_name.split(' ')[0]}, a sua encomenda <strong>${o.code}</strong> foi registada e está a aguardar pagamento. A equipa Xcento vai ligar para o ${o.customer_phone} para confirmar os detalhes.` : html`Registada a ${date(o.created_at)}.`}</p>
  </header>
  <div class="order">
    <div class="order__main">
      <div class="status-line" data-status="${o.status}">${diamond()}<span>Estado: <strong>${STATUS_LABEL[o.status]}</strong></span></div>
      ${instructions && o.status === 'aguarda_pagamento' ? html`<div class="instr"><h2 class="h-caps">${instructions.title}</h2><ul>${instructions.lines.map((l) => html`<li>${l}</li>`)}</ul></div>` : ''}
      ${orderSummaryTable(o)}
      <ol class="timeline" aria-label="Histórico da encomenda">${o.events.map((e) => html`<li><strong>${STATUS_LABEL[e.status as keyof typeof STATUS_LABEL] ?? e.status}</strong><span>${date(e.created_at)}${e.note ? ` · ${e.note}` : ''}</span></li>`)}</ol>
    </div>
    <aside class="order__side">
      <h2 class="h-caps">Entrega</h2>
      <p>${o.customer_name}<br>${o.street}${o.neighborhood ? html`, ${o.neighborhood}` : ''}<br>${o.municipality}, ${o.province}${o.reference ? html`<br><small>Ref.: ${o.reference}</small>` : ''}</p>
      <h2 class="h-caps">Contacto</h2>
      <p>${o.customer_phone}<br>${o.customer_email}</p>
      <a class="btn btn--ghost btn--block" href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">${icon('chat')}<span>Falar no WhatsApp</span></a>
      ${justCreated ? html`<a class="btn btn--primary btn--block" href="/loja">Continuar a explorar</a>` : ''}
    </aside>
  </div>
</section>`;
  return layout(ctx, { title: `Encomenda ${o.code}`, description: 'Detalhes da encomenda.', path: `/encomenda/${o.code}`, noindex: true, scripts: justCreated ? ['order-done'] : [] }, body);
}
