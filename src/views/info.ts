// Páginas institucionais. Conteúdos marcados com DRAFT precisam de validação da Xcento
// antes da publicação (políticas comerciais não foram inventadas).
import { config } from '../config.ts';
import type { Ctx } from '../http.ts';
import { html, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';
import { layout } from './layout.ts';

const DRAFT = html`<p class="draft" role="note">${icon('shield')}<span>Versão provisória. Este texto está a ser revisto pela Xcento e pode mudar. Em caso de dúvida, fale connosco antes de encomendar.</span></p>`;

function infoPage(ctx: Ctx, o: { title: string; path: string; description: string; lede?: string; draft?: boolean; body: SafeHtml; jsonLd?: unknown[] }): string {
  const body = html`
<article class="info">
  <header class="info__head">
    <nav class="crumbs" aria-label="Localização"><ol><li><a href="/">Início</a></li><li aria-current="page">${o.title}</li></ol></nav>
    <h1 class="h-display">${o.title}</h1>
    ${o.lede ? html`<p class="info__lede">${o.lede}</p>` : ''}
  </header>
  ${o.draft ? DRAFT : ''}
  <div class="prose">${o.body}</div>
</article>`;
  return layout(ctx, { title: o.title, description: o.description, path: o.path, jsonLd: o.jsonLd }, body);
}

export function aboutPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'A Xcento', path: '/sobre',
    description: 'Xcento Aromas: difusores de aromas em varetas, em Angola.',
    lede: 'Aromas para a casa, apresentados como um perfume: vidro, ouro e um laço em cada frasco.',
    body: html`
      <p>A Xcento Aromas cria e vende aromas para espaços em Angola. Esta loja online reúne os difusores em varetas da marca: Black Bonsoir, Red Hipnoz, Black Orkid e Cristal Love.</p>
      <p>Cada difusor perfuma de forma contínua através das varetas, sem chama e sem electricidade. Os frascos vão de 130 ml a 270 ml, para escolher pelo tamanho da divisão.</p>
      <h2>Onde encontrar a Xcento</h2>
      <p>Para saber qual é o ponto Xcento mais próximo, ou para pedidos de empresas e eventos, fale connosco por telefone ou WhatsApp.</p>
      <p><a class="btn btn--primary" href="/contactos">Contactos</a></p>`,
  });
}

export function contactPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Contactos', path: '/contactos',
    description: 'Fale com a Xcento Aromas por telefone, WhatsApp ou formulário.',
    lede: 'Respondemos a dúvidas sobre aromas, encomendas e entregas.',
    body: html`
      <div class="contact">
        <ul class="contact__list">
          ${config.contact.phones.map((p) => html`<li><a href="tel:${p.replace(/\s/g, '')}">${icon('phone')}<span><strong>Telefone</strong>${p}</span></a></li>`)}
          <li><a href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">${icon('chat')}<span><strong>WhatsApp</strong>${config.contact.phones[0]}</span></a></li>
          <li><a href="${config.contact.instagram}" rel="noopener" target="_blank">${icon('instagram')}<span><strong>Instagram</strong>@xcento.ao</span></a></li>
        </ul>
        <form class="contact__form" data-form="/api/contact" data-reset novalidate>
          <h2 class="h-caps">${diamond()}Enviar mensagem</h2>
          <div class="row2">
            <label class="field"><span>Nome</span><input name="name" required maxlength="100" autocomplete="name"><b class="field__err" data-err="name"></b></label>
            <label class="field"><span>Telemóvel <em>(opcional)</em></span><input name="phone" type="tel" maxlength="20" autocomplete="tel"><b class="field__err" data-err="phone"></b></label>
          </div>
          <label class="field"><span>E-mail</span><input name="email" type="email" required maxlength="254" autocomplete="email"><b class="field__err" data-err="email"></b></label>
          <label class="select select--block"><span>Assunto</span><select name="subject"><option>Dúvida sobre um aroma</option><option>Encomenda</option><option>Entrega</option><option>Empresas e eventos</option><option>Outro</option></select></label>
          <label class="field"><span>Mensagem</span><textarea name="message" rows="5" required maxlength="2000"></textarea><b class="field__err" data-err="message"></b></label>
          <label class="hp" aria-hidden="true">Não preencher<input name="website" tabindex="-1" autocomplete="off"></label>
          <p class="form-msg" data-form-msg role="status"></p>
          <button class="btn btn--primary" type="submit">Enviar</button>
          <p class="fine">A mensagem fica registada para a equipa Xcento, que responde por e-mail ou telefone.</p>
        </form>
      </div>`,
  });
}

const FAQ: [string, string][] = [
  ['Como funciona um difusor em varetas?', 'O aroma sobe pelas varetas e espalha-se no ar de forma contínua, sem chama e sem electricidade. Quanto mais varetas usar, mais intenso fica o aroma.'],
  ['Como faço uma encomenda?', 'Adicione os difusores ao carrinho, indique os seus dados e a morada e confirme. A encomenda fica registada e a equipa Xcento contacta-o para confirmar os detalhes e o custo de entrega.'],
  ['Como pago?', 'Por transferência bancária, com a referência da encomenda no descritivo. A encomenda passa a “paga” quando a Xcento confirma a recepção. Não pedimos dados de cartão.'],
  ['Quanto custa a entrega e quanto demora?', 'O custo e o prazo dependem da morada e são confirmados pela equipa antes do pagamento. Veja a página de entregas.'],
  ['Preciso de criar conta?', 'Não. Pode encomendar sem conta. Com conta, acompanha o estado das encomendas e guarda moradas e favoritos.'],
  ['Posso devolver um produto?', 'Veja a política de devoluções ou fale connosco antes de enviar qualquer produto.'],
];

export function faqPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Perguntas frequentes', path: '/perguntas-frequentes',
    description: 'Respostas sobre difusores, encomendas, pagamentos e entregas na Xcento Aromas.',
    body: html`<div class="faq">${FAQ.map(([q, a]) => html`<details><summary>${diamond()}<span>${q}</span></summary><p>${a}</p></details>`)}</div>
      <p>Não encontrou a resposta? <a href="/contactos">Fale connosco</a>.</p>`,
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }],
  });
}

export function deliveryPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Entregas', path: '/entregas', draft: true,
    description: 'Como funcionam as entregas das encomendas Xcento Aromas.',
    body: html`
      <h2>Como funciona</h2>
      <ol><li>Faz a encomenda online e indica a morada e um ponto de referência.</li>
      <li>A equipa Xcento contacta-o pelo telemóvel indicado para confirmar a encomenda, o custo e o prazo de entrega.</li>
      <li>Depois do pagamento confirmado, a encomenda é preparada e enviada.</li></ol>
      <h2>Custos e prazos</h2>
      <p>Os custos e prazos de entrega por província estão a ser definidos pela Xcento e são sempre confirmados consigo antes do pagamento.</p>
      <h2>Localização</h2>
      <p>No checkout pode partilhar a localização do telemóvel. É opcional e serve apenas para facilitar a entrega dessa encomenda.</p>`,
  });
}

export function returnsPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Devoluções', path: '/devolucoes', draft: true,
    description: 'Política de devoluções da Xcento Aromas.',
    body: html`
      <p>A política de devoluções da loja online está a ser definida pela Xcento.</p>
      <p>Se recebeu um produto danificado ou diferente do encomendado, contacte-nos o mais depressa possível pelo telefone ou WhatsApp ${config.contact.phones[0]}, com o código da encomenda e uma fotografia do produto.</p>`,
  });
}

export function privacyPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Política de privacidade', path: '/privacidade', draft: true,
    description: 'Como a Xcento Aromas trata os seus dados pessoais.',
    body: html`
      <h2>Que dados recolhemos</h2>
      <ul><li>Dados da encomenda: nome, e-mail, telemóvel, morada, notas e, se o permitir, a localização do telemóvel.</li>
      <li>Dados de conta: nome, e-mail, telemóvel e palavra-passe (guardada apenas em formato cifrado irreversível).</li>
      <li>Newsletter: e-mail e data do consentimento.</li>
      <li>Mensagens enviadas pelo formulário de contacto.</li></ul>
      <h2>Para que os usamos</h2>
      <p>Para processar e entregar encomendas, responder a pedidos e, com o seu consentimento, enviar novidades. Não vendemos dados pessoais.</p>
      <h2>Pagamentos</h2>
      <p>A loja não pede nem guarda dados de cartões bancários.</p>
      <h2>Cookies</h2>
      <p>Usamos apenas cookies técnicos necessários: sessão de conta, protecção contra pedidos forjados e acesso à sua encomenda. Não usamos cookies de publicidade. O carrinho e os favoritos de visitantes ficam guardados no próprio navegador.</p>
      <h2>Os seus direitos</h2>
      <p>Pode pedir acesso, correcção ou eliminação dos seus dados através dos <a href="/contactos">contactos</a>. A Xcento trata dados pessoais de acordo com a Lei n.º 22/11 de Protecção de Dados Pessoais de Angola.</p>`,
  });
}

export function termsPage(ctx: Ctx): string {
  return infoPage(ctx, {
    title: 'Termos e condições', path: '/termos', draft: true,
    description: 'Termos e condições de utilização da loja online Xcento Aromas.',
    body: html`
      <h2>Encomendas</h2>
      <p>Uma encomenda feita no site fica registada com o estado “a aguardar pagamento”. A Xcento confirma a encomenda, a disponibilidade e o custo de entrega com o cliente antes do pagamento.</p>
      <h2>Preços</h2>
      <p>Os preços são apresentados em kwanzas (Kz). O preço válido é o calculado no momento da encomenda.</p>
      <h2>Pagamento</h2>
      <p>O pagamento é feito por transferência bancária. A encomenda só é considerada paga após confirmação pela Xcento.</p>
      <h2>Entregas e devoluções</h2>
      <p>Ver as páginas de <a href="/entregas">entregas</a> e <a href="/devolucoes">devoluções</a>.</p>`,
  });
}

export function errorPage(ctx: Ctx, status: number, message: string): string {
  const body = html`
<section class="err">
  <p class="err__code">${status}</p>
  <h1 class="h-display">${status === 404 ? 'Esta página não existe' : 'Algo correu mal'}</h1>
  <p>${message}</p>
  <p><a class="btn btn--primary" href="/loja">Ver a colecção</a> <a class="btn btn--ghost" href="/">Início</a></p>
</section>`;
  return layout(ctx, { title: status === 404 ? 'Página não encontrada' : 'Erro', description: message, path: ctx.path, noindex: true }, body);
}
