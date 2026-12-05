import type { ProductItem } from '../src/data/products';

const models: Record<string, string[]> = { Kugoo: ['G-Booster', 'G2'], Dualtron: ['Mini', 'Thunder'] };
const select = (key: string) => document.querySelector<HTMLSelectElement>(`#${key}-filter`)!;
export function bindCatalog(products: ProductItem[], draw: (items: ProductItem[]) => void) {
  const brand = select('brand'), model = select('model'), category = select('category'), sort = select('sort');
  const search = document.querySelector<HTMLInputElement>('#search-filter')!;
  for (const name of new Set(products.map(p => p.categoryUk))) category.add(new Option(name, name));
  function update() {
    const matches = products.filter(p => {
      const title = [p.titleUk, p.titleEn, p.descriptionUk].join(' ').toLowerCase();
      const universal = /брелок|стікер|одяг/i.test(p.categoryUk + ' ' + p.titleUk);
      const fits = !brand.value || universal || (model.value ? [model.value] : models[brand.value]).some(m => title.includes(m.toLowerCase()));
      return fits && (!category.value || p.categoryUk === category.value) && title.includes(search.value.trim().toLowerCase());
    });
    if (sort.value) matches.sort((a,b) => a.price == null ? Number(b.price != null) : b.price == null ? -1 : (a.price-b.price)*(sort.value==='asc'?1:-1));
    draw(matches);
  }
  brand.onchange = () => {
    model.replaceChildren(new Option('Усі моделі',''), ...(models[brand.value] || []).map(m => new Option(m,m)));
    model.disabled = !brand.value;
    update();
  };
  model.disabled = true;
  model.onchange = category.onchange = sort.onchange = search.oninput = update;
  update();
}

const notes = ['Місце для передньої номерної таблички.', 'Виміряйте вільну поверхню деки перед нанесенням стікера.', 'Перевірте зазор між крилом та колесом.'];
document.querySelectorAll<HTMLButtonElement>('[data-part]').forEach(pin => pin.onclick = () => {
  document.querySelectorAll('[data-part]').forEach(p => p.setAttribute('aria-pressed', String(p === pin)));
  document.querySelector('#part-name')!.textContent = pin.getAttribute('aria-label');
  document.querySelector('#part-info')!.textContent = notes[Number(pin.dataset.part)];
});
