const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const picker = $('#picker');
const offices = ['125368', '125364', '125360', '125362'];
let activeSection;
let selectedOffice = null;
const saved = new WeakMap();

const addressSections = $$('.address');
const contacts = {
  Дом: 'г. Москва, ул. Свободы, д. 34',
  Работа: 'г. Москва, ул. Новопесчаная, д. 25/23',
  Бабушка: 'г. Москва, ул. Героев Панфиловцев, д. 8',
  Подруга: 'г. Москва, ул. Вишнёвая, д. 4',
};
const currency = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (kopecks) => currency.format(kopecks / 100) + ' ₽';

function endpoint(section) {
  const { mode, branch, entries } = saved.get(section);
  if (mode === 1) return branch === null ? '' : 'Москва';
  const entry = entries[mode];
  if (!entry?.confirmed) return '';
  if (mode === 3) return entry.text;
  return (
    entry.text
      .split(',')[0]
      .replace(/^(?:г|д|пос)\.\s*/i, '')
      .trim() || entry.text.trim()
  );
}

function refreshQuote() {
  syncRoute();
  const locations = addressSections.map(endpoint);
  const hasRoute = locations.every(Boolean);
  const hasValue = readDeclaredValue() !== null;
  const ready = hasRoute && hasValue && massValue() > 0;
  rates.forEach((r) => (r.disabled = !hasRoute));
  $('#promo').hidden = !hasRoute;
  $('#route-prompt').textContent = hasRoute
    ? 'Введите ценность отправления, чтобы увидеть расчёт.'
    : hasValue
      ? 'Укажите, откуда и куда отправить, чтобы увидеть расчёт.'
      : 'Укажите ценность и оба адреса, чтобы увидеть расчёт.';
  $('#route-prompt').hidden = ready;
  $('#receipt').hidden = !ready;
  $('#total').textContent = '—';
  if (!ready) return paint();
  const rate = $('.rates [aria-pressed=true]').dataset;
  const base = Number(rate.base);
  const discount = base - Number(rate.price);
  const total = money(base - discount);
  $('#total').textContent = $('#fare').textContent = total;
  $('#route').textContent = locations.join(' — ');
  $('#rate-name').textContent = courierSides().length ? 'Пересылка' : rate.name;
  $('#eta').textContent = rate.days;
  $('#base').textContent = money(base);
  $('#discount').textContent = '– ' + money(discount);
  $('#bonus-value').textContent =
    '+ ' + currency.format(Math.floor((base - discount) * 0.003) / 10) + ' бонуса';
  paint();
}
$('#toggle-total').onclick = () => {
  const panel = $('#breakdown');
  panel.hidden = !panel.hidden;
  $('#toggle-total').setAttribute('aria-expanded', String(!panel.hidden));
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !picker.open && !$('#breakdown').hidden) {
    $('#toggle-total').click();
    $('#toggle-total').focus();
  }
});

function select(button) {
  $$('button', button.parentElement).forEach((item) =>
    item.setAttribute('aria-pressed', String(item === button)),
  );
}
$$('.choice button').forEach(
  (button) =>
    (button.onclick = () => {
      select(button);
      if (button.parentElement.classList.contains('rates')) refreshQuote();
    }),
);
const declaredField = $('#value');
const valueMessage = $('#value-message');
const valueFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function readDeclaredValue() {
  const raw = declaredField.value.trim().replace(/\s*₽$/, '').replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(Math.round(value * 100)) ? value : null;
}
function validateValue() {
  const invalid = readDeclaredValue() === null;
  declaredField.setAttribute('aria-invalid', String(invalid));
  valueMessage.hidden = !invalid;
  if (invalid)
    valueMessage.textContent = declaredField.value.trim()
      ? 'Введите сумму в рублях, например 1 500,50.'
      : 'Введите ценность. Можно указать 0 ₽.';
}
declaredField.addEventListener('focus', () => {
  declaredField.value = declaredField.value.replace(/\s*₽$/, '');
});
declaredField.addEventListener('input', () => {
  valueMessage.hidden = true;
  declaredField.removeAttribute('aria-invalid');
  $('#clear-value').hidden = !declaredField.value;
  refreshQuote();
});
declaredField.addEventListener('blur', () => {
  const value = readDeclaredValue();
  if (value !== null) declaredField.value = valueFormat.format(value) + ' ₽';
  validateValue();
  refreshQuote();
});
declaredField.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    declaredField.blur();
  }
});
$('#clear-value').onclick = () => {
  declaredField.value = '';
  declaredField.dispatchEvent(new Event('input'));
  declaredField.focus();
};

function stripPostalPrefix(value) {
  return value.replace(/^\s*\d{6}(?:\s*[·,;—-]\s*|\s+)(?=[а-яёa-z])/iu, '');
}
function officeIndexForInput(value) {
  if (/^\d{6}$/.test(value)) {
    const index = offices.indexOf(value);
    return index < 0 ? null : index;
  }
  const normalize = (text) =>
    stripPostalPrefix(text.toLowerCase().replace(/ё/g, 'е'))
      .replace(/^(?:г\.?\s*)?москва(?:\s*[·,]\s*|\s+)/u, '')
      .replace(/(?:^|[\s,])(?:ул(?:ица)?|дом|д)\.?(?=\s|[0-9])/gu, ' ')
      .replace(/[\s.,·]+/g, '');
  const normalized = normalize(value);
  const indexInValue = value.match(/^\s*(\d{6})\b/u)?.[1];
  const matches = streets
    .map((street, index) => (normalize(street) === normalized ? index : -1))
    .filter((index) => index >= 0 && (!indexInValue || offices[index] === indexInValue));
  return matches.length === 1 ? matches[0] : null;
}

function updateAddress(section) {
  const state = saved.get(section);
  const index = state.mode;
  const isOrigin = section.dataset.kind === 'origin';
  const branch = index === 1 ? state.branch : null;
  const field = $('.address-input input', section);
  const label = $('.branch-label', section);
  select($$('.segments button', section)[[1, 0, 2, 3][index]]);
  field.hidden = branch !== null;
  field.type = !isOrigin && index === 3 ? 'tel' : 'text';
  field.placeholder = (
    isOrigin
      ? ['Город или адрес отправителя', 'Индекс или адрес отделения']
      : ['Адрес в России', 'Индекс или адрес отделения', 'Страна и адрес получателя', '+7 (___) ___-__-__']
  )[index];
  const entry = state.entries[index];
  field.value = index === 0 && entry?.confirmed ? stripPostalPrefix(entry.text) : entry?.text || '';
  label.hidden = branch === null;
  label.textContent =
    branch === null
      ? ''
      : branch === 0
        ? '125368 · г. Москва, ул. Новопесчаная, д. 25/23, к. 14'
        : offices[branch] + ' · г. Москва';

  $('.remove', section).hidden = branch === null && !field.value;
  $('.map-link', section).hidden = !isOrigin && index > 1;
  decorate(section);
}
addressSections.forEach((section) => {
  const state = { mode: 1, entries: [], branch: null };
  saved.set(section, state);
  const input = $('.address-input input', section);
  function refresh() {
    updateAddress(section);
    refreshQuote();
  }
  input.oninput = () => {
    state.entries[state.mode] = { text: input.value, confirmed: false };
    $('.remove', section).hidden = !input.value;
    updateAddressHelper(section);
    refreshQuote();
  };
  function commitInput() {
    if (input.hidden) return;
    const value = state.mode === 0 ? stripPostalPrefix(input.value.trim()) : input.value.trim();
    if (state.mode === 1) state.branch = officeIndexForInput(value);
    const confirmed =
      input.type === 'tel' ? /^\d{10,15}$/.test(value.replace(/[\s()+-]/g, '')) : Boolean(value);
    state.entries[state.mode] = { text: value, confirmed };
    refresh();
  }
  input.onblur = commitInput;
  input.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  };
  $$('.segments button', section).forEach((button, index) => {
    button.onclick = () => {
      state.mode = [1, 0, 2, 3][index];
      refresh();
    };
  });
  $('.remove', section).onclick = () => {
    if (state.mode === 1) state.branch = null;
    state.entries[state.mode] = null;
    refresh();
    input.focus();
  };
  $('.map-link', section).onclick = () => openMap(section);
  $('.change', section).onclick = () => addAddress(section);
  $$('.tags button', section).forEach(
    (button) =>
      (button.onclick = () => {
        useContact(section, contacts[button.textContent.trim()]);
      }),
  );
});

function showOffice(index) {
  selectedOffice = index;
  $('#overview').hidden = index !== null;
  $('#detail').hidden = index === null;
  $$('.pin').forEach((pin, i) => pin.setAttribute('aria-pressed', String(index === i)));
  if (index === null) return;
  $('#street').textContent = streets[index];
  $('#office-address').textContent = 'Почтовое отделение № ' + offices[index] + ', Москва, ' + streets[index];
}
function filterPins() {
  const term = $('#query').value.toLocaleLowerCase('ru').trim();
  const pins = $$('.pin');
  pins.forEach((pin, index) => {
    const name = offices[index] + ' москва ' + streets[index].toLowerCase();
    pin.hidden = !name.includes(term);
  });
  const visible = pins.filter((pin) => !pin.hidden).length;
  $('#empty').hidden = visible !== 0;
  $('.map').classList.toggle('filtered', !!term && visible === 1);
}
function openMap(section) {
  activeSection = section;
  const origin = section.dataset.kind === 'origin';
  $('#modal-heading').textContent = origin ? 'Откуда отправить' : 'Куда доставить';
  $('#hint').textContent = origin ? 'Выберите откуда отправить' : 'Выберите куда отправить';
  $('#return-note').hidden = !origin;
  $('#apply').textContent = origin ? 'Отправить отсюда' : 'Доставить сюда';
  $('#query').value = '';
  filterPins();
  setMode(saved.get(section).mode === 0);
  if (saved.get(section).mode === 1) showOffice(saved.get(section).branch);
  picker.showModal();
  $('#dismiss').focus({ preventScroll: true });
}
$$('.pin').forEach((pin, index) => (pin.onclick = () => showOffice(index)));
$('#query').oninput = filterPins;
$('#back').onclick = () => showOffice(null);
$('#dismiss').onclick = () => picker.close();
$('#apply').onclick = () => {
  const state = saved.get(activeSection);
  state.box = false;
  state.mode = 1;
  state.branch = selectedOffice;
  updateAddress(activeSection);
  refreshQuote();
  picker.close();
  activeSection.scrollIntoView({ block: 'center' });
};
// Touch and trackpad scrolling are native. A mouse can drag the same row.
for (const rail of $$('.sizes')) {
  let drag = null;
  let suppressClick = false;
  rail.addEventListener('pointerdown', (event) => {
    suppressClick = false;
    if (event.pointerType === 'mouse' && event.button === 0)
      drag = { x: event.clientX, start: rail.scrollLeft };
  });
  rail.addEventListener('pointermove', (event) => {
    if (!drag || !event.buttons) return;
    const distance = event.clientX - drag.x;
    if (Math.abs(distance) < 5 && !suppressClick) return;
    rail.setPointerCapture(event.pointerId);
    rail.classList.add('dragging');
    suppressClick = true;
    rail.scrollLeft = drag.start - distance;
  });
  const stop = () => {
    drag = null;
    rail.classList.remove('dragging');
  };
  rail.addEventListener('pointerup', stop);
  rail.addEventListener('pointercancel', stop);
  rail.addEventListener(
    'click',
    (event) => {
      if (suppressClick) {
        event.stopImmediatePropagation();
        suppressClick = false;
      }
    },
    true,
  );
  rail.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const next =
      event.key === 'ArrowLeft' ? event.target.previousElementSibling : event.target.nextElementSibling;
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    next.click();
  });
}
let checkout = false,
  courier = false;
const [origin, dest] = addressSections;
const desktop = matchMedia('(min-width: 960px)');
const field = (name, type = 'text') =>
  '<label>' + name + '<input autocomplete="off" type="' + type + '"></label>';
$('#custom').innerHTML = ['Длина, см', 'Ширина, см', 'Высота, см'].map((n) => field(n, 'number')).join('');
const summary = $$('.summary'),
  rates = $$('.rates button');

const streets = [
  'Новопесчаная ул., 25/23',
  'ул. Свободы, 36',
  'ул. Героев Панфиловцев, 10',
  'ул. Вишнёвая, 2',
];
function courierSides() {
  return addressSections.filter((s) => saved.get(s).mode === 0);
}
function nearby(value) {
  if (!value) return null;
  const patterns = [/новопесчан/i, /свободы/i, /панфиловцев/i, /вишн[её]в/i];
  const i = patterns.findIndex((p) => p.test(value.toLowerCase()));
  return i < 0 ? null : i;
}
function useContact(s, value) {
  const st = saved.get(s);
  st.entries[0] = { text: value, confirmed: true };
  if (st.mode === 1) {
    const branch = nearby(value);
    if (branch === null) {
      openMap(s);
      query.value = value;
      query.oninput();
      return;
    }
    st.branch = branch;
    st.entries[1] = null;
  }
  updateAddress(s);
  refreshQuote();
}
function chooseRate(rate) {
  const toCourier = rate === rates[2],
    sides = courierSides();
  if (!toCourier && !sides.length) {
    select(rate);
    refreshQuote();
    return;
  }
  const modal = $('#route-change'),
    options = $('#route-options');
  options.replaceChildren();
  $('#change-heading').textContent = toCourier
    ? 'Где нужен курьер?'
    : 'Перейти на тариф «' + rate.dataset.name + '»?';
  $('#change-note').textContent = toCourier
    ? 'Стоимость по тарифу «Курьер экспресс» — от 715,70 ₽.'
    : 'Курьера заменят отделения. Проверьте их после перехода. Адреса сохранятся.';
  const changes = [];
  for (const s of addressSections) {
    const st = saved.get(s);
    if (st.mode > 1 || (!toCourier && st.mode !== 0)) continue;
    const row = document.createElement('label'),
      box = document.createElement('input');
    const branch = nearby(st.entries[0]?.text) ?? st.branch;
    const side = s === origin ? 'Отправка' : 'Получение';
    if (toCourier) {
      box.type = 'checkbox';
      box.checked = st.mode === 0;
      row.append(box, s === origin ? 'Забрать у отправителя' : 'Доставить получателю');
    } else
      row.textContent =
        side +
        ' — ' +
        (branch == null ? 'нужно выбрать отделение' : offices[branch] + ', ' + streets[branch]);
    options.append(row);
    changes.push({ s, st, box, branch });
  }
  const apply = $('#change-confirm');
  const valid = () => (apply.disabled = toCourier && !changes.some((x) => x.box.checked));
  options.onchange = valid;
  valid();
  apply.textContent = toCourier ? 'Применить' : 'Перейти';
  apply.onclick = () => {
    modal.close();
    let missing;
    for (const { s, st, box, branch } of changes) {
      const mode = toCourier && box.checked ? 0 : 1;
      if (st.mode === mode) continue;
      st.mode = mode;
      st.box = false;
      if (mode === 1) st.branch = branch;
      updateAddress(s);
      if (!endpoint(s)) missing ??= s;
    }
    if (!toCourier) lastOfficeRate = rate;
    refreshQuote();
    if (missing) {
      missing.scrollIntoView({ block: 'center' });
      $('.address-input input', missing).focus();
    }
  };
  modal.showModal();
}
rates.forEach((rate) => (rate.onclick = () => chooseRate(rate)));

let lastOfficeRate = rates[0];
function syncRoute() {
  const sides = courierSides(),
    home = sides.length > 0;
  const selected = rates.find((rate) => rate.ariaPressed === 'true');
  if (selected && selected !== rates[2]) lastOfficeRate = selected;

  select(home ? rates[2] : lastOfficeRate);
  const detail = !home
    ? 'Курьером от двери до двери'
    : sides.length === 2
      ? 'От двери до двери'
      : sides[0] === origin
        ? 'Курьер заберёт посылку у отправителя'
        : 'Курьер доставит посылку получателю';
  $('small', rates[2]).textContent = detail;

  $('#courier-fee').hidden = true;
  $('#rate-name').textContent = home ? 'Пересылка' : lastOfficeRate.dataset.name;
}
function massValue() {
  return Number(
    $('#mass')
      .value.replace(/\s*кг$/, '')
      .replace(',', '.'),
  );
}
function weight() {
  return massValue().toLocaleString('ru-RU') + ' кг';
}
const letter = () => $('.parcel .type button:last-child').ariaPressed === 'true';
function paint() {
  const ready = !$('#receipt').hidden;
  const pay =
    $('#extras .segments button:last-child').ariaPressed !== 'true' &&
    $('.pay button:last-child').ariaPressed !== 'true';
  const btn = $('#continue');
  $('#route-prompt').textContent = 'Заполните форму для расчёта сроков и стоимости пересылки';
  if (!ready) $('#total').textContent = '— ₽';
  if (ready) {
    const rate = $('.rates [aria-pressed=true]').dataset;
    const amount = Number(rate.price) + (checkout && $('#express').checked ? 21930 : 0);
    $('#total').textContent = money(amount);
    $('#eta').textContent = rate.days;
    $('#route').textContent = addressSections
      .map((s) =>
        saved.get(s).mode === 3
          ? 'По телефону'
          : saved.get(s).mode === 2
            ? $('.country input', s).value
            : endpoint(s),
      )
      .join(' — ');
    $('#receipt .receipt-line:nth-child(2)').lastChild.textContent = weight();
    $('#bonus-value').parentElement.hidden = checkout && !pay;
    $('#surcharge').hidden = !checkout || !$('#express').checked;
  }
  btn.textContent =
    checkout && desktop.matches
      ? pay
        ? 'Оплатить ' + $('#total').textContent
        : 'Получить трек-номер'
      : ready && desktop.matches
        ? 'Перейти к оформлению'
        : 'Продолжить';
  $('.terms').hidden = !checkout;
  $('.links').hidden = checkout;
  summary[0].querySelector('p').textContent =
    $('#route').textContent +
    '. ' +
    weight() +
    ', ' +
    (letter() ? 'Письмо' : $('.sizes [aria-pressed=true] span').textContent);
  summary[1].querySelector('p').textContent =
    $('.rates [aria-pressed=true]').dataset.name +
    ', ' +
    $('.rates [aria-pressed=true]').dataset.days +
    '. ' +
    $('.rates [aria-pressed=true] small').textContent;
}
$('.search img').setAttribute('alt', 'Моё местоположение');
$('.search img').tabIndex = 0;
$('.search img').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.click();
};
$('#receipt').insertAdjacentHTML(
  'beforeend',
  '<div id="surcharge" hidden>Ускорение и упаковка　219,30 ₽</div>',
);
for (const [i, s] of addressSections.entries()) {
  const st = saved.get(s),
    buttons = $$('.segments button', s);
  $('.segments', s).insertAdjacentHTML('beforeend', '<button class="box" hidden></button>');
  $('.box', s).onclick = () => {
    buttons[0].click();
    st.box = true;
    decorate(s);
    select($('.box', s));
  };
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      st.box = false;
      decorate(s);
    }),
  );
  $('.address-input', s).insertAdjacentHTML(
    'beforebegin',
    '<div class="country" hidden>' +
      field('Страна') +
      field('Населённый пункт') +
      '</div><p class="caption" id="address-caption-' +
      s.dataset.kind +
      '"></p>',
  );
  $('.address-input', s).insertAdjacentHTML('afterend', '<div class="suggest" hidden></div>');
  s.insertAdjacentHTML(
    'beforeend',
    '<div class="more" hidden><div class="mailbox" hidden>' +
      field('Номер абонементного ящика') +
      '</div><div class="near"><div class="booking office-card"><strong>Запишитесь в отделение, чтобы избежать очередей</strong><p></p><button class="book">Записаться в отделение</button><button class="another">Выбрать другое отделение</button><div class="slots" hidden><label>Дата и время посещения<input type="datetime-local"></label></div></div><div class="booking courier-card">Укажите дополнительные данные для вызова курьера<button class="primary call-courier">Вызвать курьера</button><div class="details" hidden><label>Дата и время приезда<input type="datetime-local"></label><label>Комментарий для курьера<input type="text" placeholder="Например, код домофона"></label></div></div></div><h3>' +
      (i ? 'Кому' : 'От кого') +
      '</h3><div class="pair">' +
      field('ФИО') +
      field(i ? 'Телефон' : 'Телефон <span>(необязательно)</span>', 'tel') +
      '</div><label><input type="checkbox" role="switch">Уведомление получателю<img src="assets/step-help.svg" title="Получатель получит уведомление об отправлении" alt=""></label></div>',
  );
  $('.another', s).onclick = () => openMap(s);
  for (const [button, body] of [
    ['.book', '.slots'],
    ['.call-courier', '.details'],
  ]) {
    const trigger = $(button, s),
      panel = $(body, s),
      title = trigger.textContent;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.onclick = () => {
      panel.hidden = !panel.hidden;
      trigger.setAttribute('aria-expanded', String(!panel.hidden));
      trigger.textContent = panel.hidden ? title : 'Свернуть';
      if (!panel.hidden) $('input', panel).focus();
    };
  }
  const input = $('.address-input input', s),
    suggest = $('.suggest', s);
  function list() {
    const q = input.value.toLowerCase().trim();
    const options =
      st.mode === 1
        ? offices.map((o, j) => o + ' · Москва, ' + streets[j])
        : [
            ...new Set([
              ...(st.history || []),
              ...Object.values(contacts),
              'г. Санкт-Петербург, ул. Ленина, д. 105/12',
              'г. Москва, ул. Грина, д. 24',
            ]),
          ];
    suggest.replaceChildren();
    if (st.mode < 2)
      options.forEach((v, j) => {
        if (!v.toLowerCase().includes(q)) return;
        const b = document.createElement('button');
        b.textContent = v;
        b.onpointerdown = (e) => e.preventDefault();
        b.onclick = () => {
          input.value = v;
          input.blur();
          if (st.mode === 1) st.branch = j;
          st.entries[st.mode] = { text: v, confirmed: true };
          updateAddress(s);
          refreshQuote();
          suggest.hidden = true;
        };
        suggest.append(b);
      });
    suggest.hidden = !suggest.childElementCount;
  }
  input.addEventListener('focus', list);
  input.addEventListener('input', list);
  input.addEventListener('blur', () => {
    suggest.hidden = true;
    if (input.value.trim() && st.mode === 0) st.history = [input.value, ...(st.history || [])].slice(0, 4);
  });
}
function updateAddressHelper(s) {
  const st = saved.get(s),
    helper = $('.helper', s),
    entry = st.entries[st.mode];
  const typed = entry?.text.trim(),
    full = st.mode === 0 && !!typed && entry.confirmed;
  for (const chip of $$('.tags button', s)) {
    const value = contacts[chip.textContent.trim()];
    chip.ariaPressed = String(
      !!value &&
        (st.mode === 1 ? st.branch !== null && nearby(value) === st.branch : full && typed === value),
    );
  }
  $('.tags', s).hidden = st.mode > 1 || !!st.box;
  $('.change', s).hidden = !full;
  let message = !checkout && st.mode < 2 ? 'Введите полный адрес для более точного расчёта' : '';
  if (st.mode === 0 && typed)
    message = full ? 'Доставим курьером' : 'Введите полный адрес для более точного расчёта';
  if (st.mode === 1 && st.branch !== null)
    message =
      s === origin ? 'Отнесите посылку в это отделение' : 'Получатель заберёт посылку в этом отделении';
  if (st.mode === 1 && st.branch === null && typed) message = 'Выберите отделение из списка или на карте';
  if (st.mode === 3 && !endpoint(s)) message = 'Введите номер телефона получателя';
  if (st.mode === 2 && !checkout && !endpoint(s)) message = 'Введите полный адрес для более точного расчёта';
  helper.textContent = message;
  helper.hidden = !message;
}
function addAddress(section) {
  const value = stripPostalPrefix(saved.get(section).entries[0]?.text.trim() || '');
  if (!value) return;
  const dialog = $('#save-address'),
    name = $('input', dialog);
  $('p', dialog).textContent = value;
  name.value = '';
  $('form', dialog).onsubmit = (e) => {
    e.preventDefault();
    const title = name.value.trim();
    if (!title || Object.hasOwn(contacts, title)) return fail(name, 'Укажите новое название');
    Object.defineProperty(contacts, title, { value, enumerable: true });
    for (const s of addressSections) {
      const chip = $('.tags button', s).cloneNode(true);
      chip.lastChild.textContent = title;
      chip.onclick = () => useContact(s, value);
      $('.tags', s).prepend(chip);
      $('.tags', s).scrollLeft = 0;
    }
    dialog.close();
  };
  dialog.showModal();
  name.focus();
}
function decorate(s) {
  const i = s === dest,
    st = saved.get(s),
    b = st.mode === 1;
  if (!b) st.box = false;
  const box = $('.box', s);
  box.hidden = !checkout || st.mode === 2;
  box.textContent = i
    ? desktop.matches
      ? 'В абонементный ящик'
      : 'В абон. ящик'
    : desktop.matches
      ? 'Из абонементного ящика'
      : 'Из абон. ящика';
  box.ariaPressed = String(!!st.box);
  if (st.box && checkout) select(box);
  $('.mailbox', s).hidden = !st.box;
  $('.more', s).hidden = !checkout;
  $('.country', s).hidden = st.mode !== 2;
  $('.country', s).oninput = refreshQuote;
  const caption = $('.caption', s);
  const addressField = $('.address-input input', s);
  const fieldName =
    (i && st.mode === 3 ? 'Телефон ' : b ? 'Индекс ' : 'Адрес ') + (i ? 'получателя' : 'отправителя');
  caption.textContent = st.mode === 3 ? '' : b ? 'Индекс или адрес отделения' : 'Адрес';
  caption.hidden = st.mode === 3;
  addressField.setAttribute('aria-label', fieldName);
  if (st.mode !== 3) {
    addressField.setAttribute('aria-labelledby', caption.id);
    addressField.placeholder = 'Введите значение';
  } else addressField.removeAttribute('aria-labelledby');
  $('.mailbox input', s).placeholder = 'Введите значение';
  $('.mailbox', s).hidden = !checkout || !st.box;
  $('h2', s).textContent = checkout ? (i ? 'Получить' : 'Отправить') : i ? 'Куда' : 'Откуда';
  if (i) {
    const bs = $$('.segments button', s);
    bs[2].hidden = checkout;
    bs[3].hidden = checkout;
    bs[0].parentElement.hidden = checkout && st.mode === 2;
  }
  $('.near', s).hidden = i || !checkout || (!st.box && !endpoint(s));
  $('.office-card', s).hidden = !b || st.box;
  $('.courier-card', s).hidden = b || st.box;
  if (st.box) $('.near', s).hidden = true;
  const card = $('.office-card', s);
  if (card.dataset.branch !== String(st.branch)) {
    card.dataset.branch = String(st.branch);
    $('.slots input', card).value = '';
    $('.slots', card).hidden = true;
    $('.book', card).textContent = 'Записаться в отделение';
    $('.book', card).setAttribute('aria-expanded', 'false');
  }
  $('p', card).textContent =
    b && st.branch !== null ? offices[st.branch] + ' · г. Москва, ' + streets[st.branch] : '';

  if (b && st.branch !== null)
    $('.branch-label', s).textContent = offices[st.branch] + ' · Москва, ' + streets[st.branch];

  updateAddressHelper(s);
}
function step(next, focus) {
  checkout = next;
  document.body.classList.toggle('checkout', next);
  const st = saved.get(dest);
  if (next && st.mode === 3) {
    $('.pair input[type=tel]', dest).value = st.entries[3].text;
    st.phone = true;
    st.mode = 1;
    st.branch = 0;
    $('.pair input', dest).value ||= 'Иванов Иван Иванович';
    for (const field of $$('.pair input', dest)) field.dispatchEvent(new Event('input'));
  } else if (!next && st.phone) {
    if (st.mode === 1 && st.branch === 0) {
      const number = $('.pair input[type=tel]', dest).value;
      st.entries[3] = { text: number, confirmed: /^\d{10,15}$/.test(number.replace(/\D/g, '')) };
      st.mode = 3;
    }
    st.phone = false;
  }
  summary.forEach((s) => (s.hidden = !next));
  $('.parcel').hidden = $('.delivery').hidden = next;
  $('#extras').hidden = !next;
  if (next) syncServices();
  addressSections.forEach(updateAddress);
  $('#breakdown').hidden = true;
  $('#toggle-total').ariaExpanded = 'false';
  refreshQuote();
  if (focus) focus.scrollIntoView({ block: 'center' });
  else scrollTo(0, 0);
}
summary.forEach((s, i) => ($('button', s).onclick = () => step(false, i ? $('.delivery') : null)));
function fail(el, msg) {
  el.focus();
  el.setCustomValidity(msg);
  el.reportValidity();
  el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
}
$('#continue').onclick = () => {
  if (!(massValue() > 0)) return fail($('#mass'), 'Укажите вес в килограммах');
  if (readDeclaredValue() === null) {
    validateValue();
    declaredField.focus();
    return;
  }
  for (const s of addressSections) {
    if (saved.get(s).mode === 2)
      for (const x of $$('.country input', s)) if (!x.value.trim()) return fail(x, 'Заполните поле');
    if (!endpoint(s))
      return fail($('.address-input input', s), 'Укажите адрес или корректный номер телефона');
    if (checkout) {
      const [name, tel] = $$('.pair input', s);
      if (saved.get(s).box && !$('.mailbox input', s).value)
        return fail($('.mailbox input', s), 'Укажите номер ящика');
      if (!name.value.trim()) return fail(name, 'Укажите ФИО');
      if ((s === dest || tel.value) && !/^\d{10,15}$/.test(tel.value.replace(/\D/g, '')))
        return fail(tel, 'Проверьте номер телефона');
    }
  }
  if (!checkout) return step(true);
  if ($('#cod').checked && (!$('#cod-field input').value || !$('#cod-field input').checkValidity()))
    return fail($('#cod-field input'), 'Укажите сумму от 1 ₽ до объявленной ценности');
  if (!$('#agree').checked) return fail($('#agree'), 'Подтвердите согласие');
  $('#success').showModal();
};
// The single optional upgrade can be cancelled by activating it again.
let upgraded = false;
$('#express').onclick = (e) => {
  upgraded = !upgraded;
  e.currentTarget.checked = upgraded;
  refreshQuote();
};
function syncServices() {
  const insured = $('#insured').checked;
  const online = $('.pay .counter').ariaPressed !== 'true' && !$('.pay').hidden;
  for (const id of ['cod', 'inventory']) {
    const option = $('#' + id);
    option.disabled = !insured || (id === 'inventory' && online);
    if (option.disabled) option.checked = false;
  }
  $('#cod-field').hidden = !$('#cod').checked;
  $('#cod-field input').max = readDeclaredValue() || 0;
  $('.instructions').hidden = !online;
  if (!desktop.matches && $('.visa').ariaPressed === 'true') select($('.sbp'));
  refreshQuote();
}
$('#extras').onchange = syncServices;
desktop.addEventListener?.('change', syncServices);
$$('#extras .segments button, .pay button').forEach(
  (b) =>
    (b.onclick = () => {
      select(b);
      $('.pay').hidden = $('#extras .segments button:last-child').ariaPressed === 'true';
      syncServices();
    }),
);
function packageChange() {
  $('.sizes').hidden = letter();
  $('#pages').hidden = letter();
  refreshQuote();
}
$$('.parcel .choice button').forEach((b) => b.addEventListener('click', packageChange));

function resize() {
  $('h1').textContent = desktop.matches ? 'Оформить посылку или письмо' : 'Оформить отправление';
  addressSections.forEach(decorate);
  refreshQuote();
}
for (const s of addressSections) {
  const row = document.createElement('div'),
    col = document.createElement('div'),
    caption = $('.caption', s);
  row.className = 'route-fields';
  caption.before(row);
  row.append(col, $('.mailbox', s));
  col.append(caption, $('.address-input', s), $('.suggest', s));
}
addressSections.forEach(updateAddress);
desktop.onchange = resize;
resize();
const query = $('#query'),
  mode = $$('#mode button'),
  house = $('#house');
function setMode(isCourier) {
  courier = isCourier;
  select(mode[+courier]);
  $('.markers').hidden = courier;
  house.hidden = $('#courier').hidden = !courier;
  query.placeholder = courier ? 'Улица, дом' : 'Адрес, индекс';
  query.value = courier ? saved.get(activeSection).entries[0]?.text || '' : '';
  $('#courier button').textContent = activeSection === origin ? 'Забрать отсюда' : 'Доставить сюда';
  $('#courier h2').textContent = activeSection === origin ? 'Адрес отправителя' : 'Адрес доставки';
  query.oninput();
}
mode.forEach((b, i) => (b.onclick = () => setMode(!!i)));
const clearSearch = document.createElement('button');
clearSearch.type = 'button';
clearSearch.className = 'remove';
clearSearch.setAttribute('aria-label', 'Очистить поиск');
clearSearch.innerHTML = '<img src="./assets/clear.svg" alt="">';
query.parentElement.append(clearSearch);
clearSearch.onclick = () => {
  query.value = '';
  query.oninput();
  query.focus();
};
query.oninput = () => {
  clearSearch.hidden = !query.value;
  if (courier) {
    $('#overview').hidden = $('#detail').hidden = true;
    $('#courier p').textContent = query.value.trim() || 'Введите любой адрес или выберите дом на карте';
    $('#courier button').disabled = !query.value.trim();
  } else {
    showOffice(null);
    filterPins();
    const pins = $$('.pin:not([hidden])');
    if (query.value && pins.length === 1) showOffice(+pins[0].dataset.index);
  }
};
$('.map').onclick = (e) => {
  if (!courier) return;
  const r = $('.map').getBoundingClientRect(),
    x = (e.clientX - r.left) / r.width,
    y = (e.clientY - r.top) / r.height;
  house.style.left = x * 100 + '%';
  house.style.top = y * 100 + '%';
  query.value =
    'Москва, ' +
    ['ул. Грина', 'ул. Новопесчаная', 'ул. Свободы'][Math.min(2, Math.floor(x * 3))] +
    ', д. ' +
    Math.max(1, Math.round(y * 40));
  query.oninput();
};
$('.search img').onclick = () => {
  query.value = courier ? 'Москва, ул. Грина, д. 24' : '125368';
  query.oninput();
};
$('#courier button').onclick = () => {
  const st = saved.get(activeSection);
  st.mode = 0;
  st.entries[0] = { text: stripPostalPrefix(query.value.trim()), confirmed: true };
  st.box = false;
  updateAddress(activeSection);
  refreshQuote();
  picker.close();
};
$('#back').onclick = () => {
  query.value = '';
  query.oninput();
};
query.onkeydown = (e) => {
  if (e.key === 'Enter') {
    if (courier) $('#courier button').click();
    else if (selectedOffice !== null) $('#apply').click();
    else $('.pin:not([hidden])')?.click();
  }
};

for (const input of $$(
  '.address label input:not([type=checkbox]), #custom input, #cod-field input, #save-address input',
)) {
  if (input.type === 'datetime-local') continue;
  const wrap = document.createElement('span'),
    erase = document.createElement('button');
  wrap.className = 'clearable';
  input.before(wrap);
  wrap.append(input);
  erase.className = 'erase';
  erase.type = 'button';
  erase.setAttribute('aria-label', 'Очистить поле');
  erase.innerHTML = '<img src="./assets/clear.svg" alt="">';
  wrap.append(erase);
  const sync = () => (erase.hidden = !input.value);
  input.addEventListener('input', sync);
  input.addEventListener('focus', sync);
  sync();
  erase.onclick = (e) => {
    e.preventDefault();
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  };
}

const mass = $('#mass'),
  clearMass = $('#clear-mass');
mass.onfocus = () => (mass.value = mass.value.replace(/\s*кг$/, ''));
mass.oninput = () => {
  clearMass.hidden = !mass.value;
  mass.setCustomValidity('');
  refreshQuote();
};
mass.onblur = () => {
  if (massValue() > 0) mass.value = weight();
  else if (mass.value) mass.setCustomValidity('Укажите вес больше нуля');
  refreshQuote();
};
clearMass.onclick = () => {
  mass.value = '';
  mass.oninput();
  mass.focus();
};
const strip = $('.sizes'),
  custom = $('.sizes button'),
  modal = $('#dimensions'),
  fields = $$('#custom input');
let savedSize = [];
const err = document.createElement('p');
err.setAttribute('role', 'alert');
$('#custom').append(err);
fields.forEach((x) => {
  x.placeholder = 'см';
  x.min = '0.01';
  x.step = 'any';
  x.inputMode = 'decimal';
  x.oninput = () => {
    err.textContent = '';
    x.removeAttribute('aria-invalid');
  };
});
custom.onclick = () => {
  fields.forEach((f, i) => {
    f.value = savedSize[i] || '';
    f.removeAttribute('aria-invalid');
    f.dispatchEvent(new Event('input'));
  });
  modal.showModal();
  fields[0].focus();
};
$('#dismiss-size').onclick = () => modal.close();
$('#dimensions form').onsubmit = (e) => {
  e.preventDefault();
  const invalid = fields.find((x) => !(x.valueAsNumber > 0));
  if (invalid) {
    err.textContent = 'Необходимо указать габариты';
    invalid.setAttribute('aria-invalid', 'true');
    invalid.focus();
    return;
  }
  savedSize = fields.map((f) => f.value);
  $('span', custom).textContent = savedSize.join('×') + ' см';
  select(custom);
  modal.close();
  refreshQuote();
};
const [prev, next] = $$('#pages button');
function pager() {
  let end = strip.scrollWidth - strip.clientWidth;
  prev.disabled = strip.scrollLeft < 2;
  next.disabled = strip.scrollLeft >= end - 2;
  $('#pages').classList.toggle('last', strip.scrollLeft > end / 2);
}
prev.onclick = () => strip.scrollTo({ left: 0, behavior: 'smooth' });
next.onclick = () => strip.scrollTo({ left: strip.scrollWidth, behavior: 'smooth' });
strip.onscroll = pager;
window.addEventListener('resize', pager);
pager();
