// Administração: os formulários usam o tratamento genérico de app.js.
// Aqui só confirmamos as mudanças de estado que não se podem desfazer.
const { $$ } = window.XC;
for (const form of $$('form[data-form*="/status"]')) {
  form.addEventListener('submit', (e) => {
    const sel = form.elements.status;
    if (sel?.value === 'cancelada' && !confirm('Cancelar esta encomenda? O stock é reposto e o estado não pode voltar atrás.')) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, { capture: true });
}
