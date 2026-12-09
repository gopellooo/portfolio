const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const picker = $('#picker');
const offices = ['125368', '125364', '125360', '125362'];
let activeSection;
let selectedOffice = null;
const saved = new WeakMap();

const addressSections = $$('.address');
const contacts = {
  'Работа': 'г. Москва, ул. Новопесчаная, д. 25/23',
  'Бабушка': 'д. Бакеево, ул. Центральная, д. 12',
  'Подруга': 'г. Зеленоград, корп. 1106'
};
const currency = new Intl.NumberFormat('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2});
const money = kopecks => currency.format(kopecks / 100) + ' ₽';

function endpoint(section) {
  const {mode, branch, entries} = saved.get(section);
  if (mode === 1 && branch !== null) return 'Москва';
  const entry = entries[mode];
  if (!entry?.confirmed) return '';
  if (mode === 3) return entry.text;
  return entry.text.split(',')[0].replace(/^(?:г|д|пос)\.\s*/i, '').trim() || entry.text.trim();
}

function refreshQuote() {
  const locations = addressSections.map(endpoint);
  const hasRoute = locations.every(Boolean);
  const hasValue = readDeclaredValue() !== null;
  const ready = hasRoute && hasValue;
  $('#route-prompt').textContent = hasRoute ? 'Введите ценность отправления, чтобы увидеть расчёт.' : hasValue ? 'Укажите, откуда и куда отправить, чтобы увидеть расчёт.' : 'Укажите ценность и оба адреса, чтобы увидеть расчёт.';
  $('#route-prompt').hidden = ready;
  $('#receipt').hidden = !ready;
  $('#total').textContent = '—';
  if (!ready) return;
  const rate = $('.rates [aria-pressed=true]').dataset;
  const base = Number(rate.base);
  const discount = Math.round(base * .15);
  const total = money(base - discount);
  $('#total').textContent = $('#fare').textContent = total;
  $('#route').textContent = locations.join(' — ');
  $('#rate-name').textContent = rate.name;
  $('#eta').textContent = 'В течение ' + rate.days + ' дней';
  $('#base').textContent = money(base);
  $('#discount').textContent = '– ' + money(discount);
  $('#bonus-value').textContent = '+ ' + currency.format(Math.floor((base - discount) * .003) / 10) + ' бонуса';
}
$('#toggle-total').onclick = () => {
  const panel = $('#breakdown');
  panel.hidden = !panel.hidden;
  $('#toggle-total').setAttribute('aria-expanded', String(!panel.hidden));
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !picker.open && !$('#breakdown').hidden) {
    $('#toggle-total').click();
    $('#toggle-total').focus();
  }
});

function select(button) {
  $$('button', button.parentElement).forEach(item => item.setAttribute('aria-pressed', String(item === button)));
}
$$('.choice button').forEach(button => button.onclick = () => {
  select(button);
  if (button.parentElement.classList.contains('rates')) refreshQuote();
});
const declaredField = $('#value');
const valueMessage = $('#value-message');
const valueFormat = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2});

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
  if (invalid) valueMessage.textContent = declaredField.value.trim()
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
declaredField.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); declaredField.blur(); }
});
$('#clear-value').onclick = () => {
  declaredField.value = '';
  declaredField.dispatchEvent(new Event('input'));
  declaredField.focus();
};

function updateAddress(section) {
  const state = saved.get(section);
  const index = state.mode;
  const isOrigin = section.dataset.kind === 'origin';
  const branch = index === 1 ? state.branch : null;
  const field = $('.address-input input', section);
  const label = $('.branch-label', section);
  select($$('.segments button', section)[index]);
  field.hidden = branch !== null;
  field.type = !isOrigin && index === 3 ? 'tel' : 'text';
  field.placeholder = (isOrigin ? ['Город или адрес отправителя','Адрес или индекс отделения'] : ['Адрес в России','Адрес или индекс отделения','Страна и адрес получателя','Номер телефона'])[index];
  field.value = state.entries[index]?.text || '';
  label.hidden = branch === null;
  label.textContent = branch === null ? '' : branch === 0 ? '125368 · г. Москва, ул. Новопесчаная, д. 25/23, к. 14' : offices[branch] + ' · г. Москва';
  $('.change', section).hidden = branch === null;
  $('.remove', section).hidden = branch === null && !field.value;
  $('.map-link', section).hidden = !isOrigin && index > 1;
  $('.helper', section).textContent = field.type === 'tel' ? 'Введите номер телефона получателя' : 'Введите полный адрес для более точного расчёта';
  $('.helper', section).hidden = Boolean(endpoint(section));
}
addressSections.forEach(section => {
  const state = {mode:0, entries:[], branch:null};
  saved.set(section, state);
  const input = $('.address-input input', section);
  function refresh() {
    updateAddress(section);
    refreshQuote();
  }
  input.oninput = () => {
    state.entries[state.mode] = {text:input.value, confirmed:false};
    $('.remove', section).hidden = !input.value;
    $('.helper', section).hidden = false;
    refreshQuote();
  };
  function commitInput() {
    if (input.hidden) return;
    const value = input.value.trim();
    const confirmed = input.type === 'tel' ? /^\d{10,15}$/.test(value.replace(/[\s()+-]/g,'')) : Boolean(value);
    state.entries[state.mode] = {text:value, confirmed};
    refresh();
  }
  input.onblur = commitInput;
  input.onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
  };
  $$('.segments button', section).forEach((button,index) => {
    button.onclick = () => { state.mode = index; refresh(); };
  });
  $('.remove', section).onclick = () => {
    state.branch = null;
    state.entries[state.mode] = null;
    refresh();
    input.focus();
  };
  $('.map-link', section).onclick = $('.change', section).onclick = () => openMap(section);
  $$('.tags button', section).forEach(button => button.onclick = () => {
    state.mode = 0;
    state.entries[0] = {text:contacts[button.textContent.trim()], confirmed:true};
    refresh();
  });
});

function showOffice(index) {
  selectedOffice = index;
  $('#overview').hidden = index !== null;
  $('#detail').hidden = index === null;
  $$('.pin').forEach((pin, i) => pin.setAttribute('aria-pressed', String(index === i)));
  if (index === null) return;
  $('#street').textContent = index === 0 ? 'Новопесчаная ул, 25/23' : 'Почта № ' + offices[index];
  $('#office-address').textContent = 'Почтовое отделение № ' + offices[index] + ', Москва' + (index === 0 ? ', Новопесчаная ул, 25/23' : '');
  $('.hours').hidden = index !== 0;
}
function filterPins() {
  const term = $('#query').value.toLocaleLowerCase('ru').trim();
  const pins = $$('.pin');
  pins.forEach((pin, index) => {
    const name = offices[index] + ' москва' + (index === 0 ? ' новопесчаная ул, 25/23' : '');
    pin.hidden = !name.includes(term);
  });
  const visible = pins.filter(pin => !pin.hidden).length;
  $('#empty').hidden = visible !== 0;
  $('.map').classList.toggle('filtered', !!term && visible === 1);
}
function openMap(section) {
  activeSection = section;
  const origin = section.dataset.kind === 'origin';
  $('#modal-heading').textContent = origin ? 'Откуда отправить' : 'Куда отправить';
  $('#hint').textContent = origin ? 'Выберите откуда отправить' : 'Выберите куда отправить';
  $('#return-note').hidden = !origin;
  $('#apply').textContent = origin ? 'Отправить отсюда' : 'Отправить сюда';
  $('#query').value = '';
  filterPins();
  showOffice(saved.get(section).branch);
  picker.showModal();
  $('#dismiss').focus({preventScroll:true});
}
$$('.pin').forEach((pin, index) => pin.onclick = () => showOffice(index));
$('#query').oninput = filterPins;
$('#back').onclick = () => showOffice(null);
$('#dismiss').onclick = () => picker.close();
$('#apply').onclick = () => {
  const state = saved.get(activeSection);
  state.mode = 1; state.branch = selectedOffice;
  updateAddress(activeSection);
  refreshQuote();
  picker.close();
  activeSection.scrollIntoView({block:'center'});
};
$('#continue').onclick = () => {
  if (readDeclaredValue() === null) {
    validateValue();
    declaredField.focus();
    return;
  }
  const missing = addressSections.find(section => !endpoint(section));
  if (missing) $('.address-input input', missing).focus();
  else if ($('#breakdown').hidden) $('#toggle-total').click();
};

// Touch and trackpad scrolling are native. A mouse can drag the same row.
for (const rail of $$('.sizes')) {
  let drag = null;
  let suppressClick = false;
  rail.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (event.pointerType === 'mouse' && event.button === 0)
      drag = {x:event.clientX, start:rail.scrollLeft};
  });
  rail.addEventListener('pointermove', event => {
    if (!drag || !event.buttons) return;
    const distance = event.clientX - drag.x;
    if (Math.abs(distance) < 5 && !suppressClick) return;
    rail.setPointerCapture(event.pointerId);
    rail.classList.add('dragging');
    suppressClick = true;
    rail.scrollLeft = drag.start - distance;
  });
  const stop = () => { drag = null; rail.classList.remove('dragging'); };
  rail.addEventListener('pointerup', stop);
  rail.addEventListener('pointercancel', stop);
  rail.addEventListener('click', event => {
    if (suppressClick) { event.stopImmediatePropagation(); suppressClick = false; }
  }, true);
  rail.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    const next = event.key === 'ArrowLeft' ? event.target.previousElementSibling : event.target.nextElementSibling;
    if (!next) return;
    event.preventDefault();
    next.focus({preventScroll:true});
    next.scrollIntoView({block:'nearest',inline:'nearest'});
    next.click();
  });
}
refreshQuote();
