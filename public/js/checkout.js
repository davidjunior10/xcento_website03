// Checkout: resumo calculado pelo servidor, morada guardada, localização opcional
// e envio com chave de idempotência (um duplo clique nunca cria duas encomendas).
const { $, $$, el, kz, api, cart } = window.XC;
const form = $('[data-checkout]');
const summary = $('[data-summary]');

// Resumo recolhível em ecrãs estreitos (o total fica sempre visível); aberto e fixo no desktop.
const fold = $('[data-sum-fold]');
const foldTotal = $('[data-sum-total]');
if (fold) {
  const narrow = matchMedia('(max-width: 960px)');
  const sync = () => { fold.open = !narrow.matches; };
  sync();
  narrow.addEventListener('change', sync);
  fold.querySelector('summary').addEventListener('click', (e) => { if (!narrow.matches) e.preventDefault(); });
}

if (form) {
  const lines = cart.lines();
  const submit = $('[data-submit]', form);
  const msg = $('[data-form-msg]', form);
  const province = form.elements.province;

  if (!lines.length) {
    summary.replaceChildren(el('p', { text: 'O carrinho está vazio.' }), el('a', { class: 'btn btn--primary btn--block', href: '/loja', text: 'Ver a colecção' }));
    submit.disabled = true;
  }

  // chave de idempotência: uma por tentativa de encomenda, mantida enquanto o carrinho não muda
  const KEY = 'xc_idem_v1';
  const cartSig = JSON.stringify(lines);
  function idemKey() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
      if (saved && saved.sig === cartSig && /^[0-9a-f-]{36}$/.test(saved.key)) return saved.key;
    } catch { /* ignora */ }
    const key = crypto.randomUUID();
    try { sessionStorage.setItem(KEY, JSON.stringify({ sig: cartSig, key })); } catch { /* ignora */ }
    return key;
  }

  let seq = 0;
  async function renderSummary() {
    if (!lines.length) return;
    const my = ++seq;
    try {
      const q = await api('/api/cart/quote', { method: 'POST', body: { items: lines, province: province.value } });
      if (my !== seq) return;
      if (foldTotal) foldTotal.textContent = q.deliveryCents === null ? `${kz(q.totalCents)} + entrega` : kz(q.totalCents);
      const blocked = q.lines.some((l) => !l.available) || !q.lines.length;
      submit.disabled = blocked || submit.dataset.noProviders === '1';
      summary.replaceChildren(
        el('div', { class: 'sum__lines' }, q.lines.map((l) => el('div', { class: 'sum__line' },
          el('img', { src: `/assets/products/catalog/${l.image}-600.webp`, alt: '', width: 48, height: 60 }),
          el('span', { text: `${l.qty} × ${l.name}` }),
          el('span', { text: kz(l.lineCents) })))),
        q.problems.length ? el('div', { class: 'problems', role: 'alert' }, q.problems.map((p) => el('p', { text: p })), el('a', { href: '/carrinho', text: 'Ajustar o carrinho' })) : '',
        el('dl', {},
          el('div', {}, el('dt', { text: 'Subtotal' }), el('dd', { text: kz(q.subtotalCents) })),
          el('div', {}, el('dt', { text: 'Entrega' }), el('dd', { text: q.deliveryCents === null ? 'A confirmar pela equipa' : kz(q.deliveryCents) })),
          el('div', { class: 'sum__total' }, el('dt', { text: 'Total' }), el('dd', { text: q.deliveryCents === null ? `${kz(q.totalCents)} + entrega` : kz(q.totalCents) }))),
        el('p', { class: 'fine', text: 'Os preços são confirmados pelo servidor no momento da encomenda.' }),
      );
    } catch (err) {
      if (my === seq) summary.replaceChildren(el('p', { class: 'note note--warn', text: err.message }));
    }
  }
  if (submit.disabled) submit.dataset.noProviders = '1';
  province.addEventListener('change', renderSummary);
  renderSummary();

  // morada guardada
  const saved = $('[data-saved-address]', form);
  saved?.addEventListener('change', () => {
    const opt = saved.selectedOptions[0];
    if (!opt?.dataset.addr) return;
    let a;
    try { a = JSON.parse(opt.dataset.addr); } catch { return; }
    for (const k of ['province', 'municipality', 'neighborhood', 'street', 'reference']) if (form.elements[k] && typeof a[k] === 'string') form.elements[k].value = a[k];
    if (a.recipient && !form.elements.name.value) form.elements.name.value = a.recipient;
    if (a.phone && !form.elements.phone.value) form.elements.phone.value = a.phone;
    renderSummary();
  });

  // localização (opcional, só com consentimento do navegador)
  const geo = $('[data-geo]', form);
  const geoMsg = $('[data-geo-msg]', form);
  if (!('geolocation' in navigator)) geo?.remove();
  geo?.addEventListener('click', () => {
    geo.classList.add('is-busy');
    navigator.geolocation.getCurrentPosition((pos) => {
      geo.classList.remove('is-busy');
      const { latitude: lat, longitude: lng } = pos.coords;
      if (lat < -18.1 || lat > -4.3 || lng < 11.6 || lng > 24.1) {
        geoMsg.textContent = 'A localização parece estar fora de Angola e não foi guardada. Indique a morada nos campos acima.';
        return;
      }
      form.elements.lat.value = lat.toFixed(6);
      form.elements.lng.value = lng.toFixed(6);
      geoMsg.textContent = 'Localização partilhada. Será usada apenas para esta entrega.';
    }, () => {
      geo.classList.remove('is-busy');
      geoMsg.textContent = 'Não foi possível obter a localização. Pode continuar só com a morada.';
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });

  // envio
  function showErrors(fields, message) {
    for (const b of $$('[data-err]', form)) { b.textContent = ''; b.closest('.field, .select')?.classList.remove('has-err'); }
    for (const [k, v] of Object.entries(fields ?? {})) {
      const b = $(`[data-err="${CSS.escape(k)}"]`, form);
      if (b) { b.textContent = v; b.closest('.field, .select')?.classList.add('has-err'); }
    }
    msg.textContent = message ?? '';
    msg.className = `form-msg${message ? ' is-err' : ''}`;
    $('.has-err input, .has-err select', form)?.focus();
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.classList.contains('is-busy') || submit.disabled) return;
    const E = form.elements;
    const body = {
      items: lines,
      name: E.name.value.trim(), email: E.email.value.trim(), phone: E.phone.value.trim(),
      province: E.province.value, municipality: E.municipality.value.trim(), neighborhood: E.neighborhood.value.trim(),
      street: E.street.value.trim(), reference: E.reference.value.trim(), notes: E.notes.value.trim(),
      paymentMethod: form.querySelector('input[name="paymentMethod"]:checked')?.value ?? '',
      terms: E.terms.checked,
      idempotencyKey: idemKey(),
    };
    if (E.lat.value && E.lng.value) { body.lat = Number(E.lat.value); body.lng = Number(E.lng.value); }
    if (E.saveAddress) body.saveAddress = E.saveAddress.checked;
    if (!body.terms) { showErrors({ terms: 'É necessário aceitar os termos para continuar.' }, ''); return; }
    submit.classList.add('is-busy');
    showErrors({}, '');
    try {
      const res = await api('/api/orders', { method: 'POST', body });
      try { sessionStorage.removeItem(KEY); } catch { /* ignora */ }
      cart.clear();
      location.assign(res.url);
    } catch (err) {
      showErrors(err.fields, err.message);
      submit.classList.remove('is-busy');
    }
  });
}
