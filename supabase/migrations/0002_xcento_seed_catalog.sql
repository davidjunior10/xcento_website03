-- Catálogo confirmado a partir dos materiais da marca (igual à semente da loja). Preços a validar pela Xcento.
with cat as (
  insert into public.categories (id, slug, name, description, position)
  values (gen_random_uuid()::text, 'difusores', 'Difusores em varetas', 'Aroma contínuo para a casa, sem chama e sem electricidade.', 1)
  returning id
)
insert into public.products
  (id, slug, name, category_id, short_description, description, olfactory_notes, volume_ml, price_cents,
   stock, active, featured, is_new, image, accent, gallery_json, position)
select gen_random_uuid()::text, p.slug, p.name, cat.id, p.short, p.descr, null, p.ml, p.price, null, 1, p.featured, 0, p.slug, p.accent, p.gallery, p.pos
from cat, (values
  ('black-bonsoir', 'Black Bonsoir', 270, 2458860, 1, '#7A8A1E', 1,
   'Difusor em varetas de 270 ml, o maior formato da colecção.',
   'Frasco de vidro transparente de 270 ml com tampa dourada, rótulo verde-escuro com moldura dourada e laço de gorgorão verde-oliva. Difunde o aroma de forma contínua através das varetas, sem chama e sem electricidade.',
   '[]'),
  ('red-hipnoz', 'Red Hipnoz', 220, 2084360, 1, '#C2185B', 2,
   'Difusor em varetas de 220 ml com rótulo vinho e laço fúcsia.',
   'Frasco de vidro de 220 ml com tampa dourada, varetas naturais, rótulo oval vinho com ilustração floral dourada e laço de gorgorão fúcsia. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
   '[]'),
  ('black-orkid', 'Black Orkid', 150, 1602860, 1, '#E0A21B', 3,
   'Difusor em varetas de 150 ml com rótulo dourado e laço âmbar.',
   'Frasco de vidro facetado de 150 ml com tampa dourada, rótulo dourado com orquídea negra e laço de gorgorão âmbar. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
   '["video:hero-still","video:hero-ending"]'),
  ('cristal-love', 'Cristal Love', 130, 1284000, 0, '#B39DDB', 4,
   'Difusor em varetas de 130 ml com rótulo lilás e laço lavanda.',
   'Frasco de vidro quadrado de 130 ml com tampa rosé, varetas pretas, rótulo lilás com ilustração floral e laço de gorgorão lavanda. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
   '[]')
) as p(slug, name, ml, price, featured, accent, pos, short, descr, gallery);
