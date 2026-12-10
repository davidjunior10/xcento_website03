// Ícones desenhados para o projecto: grelha de 24, traço 1,5, terminações rectas
// (eco das linhas do frasco e do losango da marca).
import { raw, type SafeHtml } from './html.ts';

const P: Record<string, string> = {
  search: '<circle cx="10.5" cy="10.5" r="6.25"/><path d="M15.2 15.2 20 20"/>',
  user: '<circle cx="12" cy="8.5" r="3.75"/><path d="M4.5 20c.9-3.6 3.9-5.75 7.5-5.75s6.6 2.15 7.5 5.75"/>',
  heart: '<path d="M12 19.5s-7.25-4.4-7.25-9.6A4.15 4.15 0 0 1 12 7.4a4.15 4.15 0 0 1 7.25 2.5c0 5.2-7.25 9.6-7.25 9.6Z"/>',
  bag: '<path d="M5.25 8.25h13.5l-1 11.5H6.25l-1-11.5Z"/><path d="M9 8.25V7a3 3 0 0 1 6 0v1.25"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7"/>',
  check: '<path d="m5.5 12.5 4 4 9-9"/>',
  pin: '<path d="M12 21s-6.25-5.6-6.25-11a6.25 6.25 0 0 1 12.5 0c0 5.4-6.25 11-6.25 11Z"/><circle cx="12" cy="10" r="2.25"/>',
  truck: '<path d="M3 7h11v9H3zM14 10h3.5l3 3v3H14"/><circle cx="7" cy="17.5" r="1.75"/><circle cx="17" cy="17.5" r="1.75"/>',
  chat: '<path d="M4.5 18.75 5.6 15A7.25 7.25 0 1 1 9 18.2l-4.5.55Z"/>',
  bank: '<path d="M3.5 9.5 12 4.5l8.5 5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3.5 19.5h17"/>',
  phone: '<path d="M6.5 3.75h3l1.5 4-2 1.25a10 10 0 0 0 6 6l1.25-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.95a2 2 0 0 1 2-2.2Z"/>',
  mail: '<path d="M3.75 6.25h16.5v11.5H3.75z"/><path d="m4 6.5 8 6.25 8-6.25"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.75"/><path d="M16.9 7.1h.01"/>',
  store: '<path d="M4 9.5 5.5 4.5h13L20 9.5M5 9.5v10h14v-10M4 9.5h16M10 19.5v-5h4v5"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6l-7-2.5Z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  logout: '<path d="M14 4.5H6v15h8M10.5 12H20M16.5 8.5 20 12l-3.5 3.5"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
};

export function icon(name: keyof typeof P | string, label?: string): SafeHtml {
  const body = P[name] ?? '';
  const a11y = label ? `role="img" aria-label="${label.replace(/"/g, '')}"` : 'aria-hidden="true" focusable="false"';
  return raw(`<svg class="i" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" ${a11y}>${body}</svg>`);
}

/** O losango da marca: marcador, separador e estado activo. */
export function diamond(cls = 'dmd'): SafeHtml {
  return raw(`<svg class="${cls}" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false"><path d="M5 0 10 5 5 10 0 5Z" fill="currentColor"/></svg>`);
}
