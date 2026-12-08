const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const picker = $('#picker');
const offices = ['125368', '125364', '125360', '125362'];
let activeSection;
let selectedOffice = null;
const saved = new WeakMap();

function select(button) {
  $$('button', button.parentElement).forEach(item => item.setAttribute('aria-pressed', String(item === button)));
}
$$('.choice button').forEach(button => button.onclick = () => select(button));
$('#clear-value').onclick = () => { $('#value').value = ''; $('#value').focus(); };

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
  field.value = state.values[index] || '';
  label.hidden = branch === null;
  label.textContent = branch === null ? '' : branch === 0 ? '125368 · г. Москва, ул. Новопесчаная, д. 25/23, к. 14' : offices[branch] + ' · г. Москва';
  $('.change', section).hidden = $('.remove', section).hidden = branch === null;
  $('.map-link', section).hidden = !isOrigin && index > 1;
  $('.helper', section).textContent = field.type === 'tel' ? 'Введите номер телефона получателя' : 'Введите полный адрес для более точного расчёта';
}
$$('.address').forEach(section => {
  const state = {mode:0, values:[], branch:null};
  saved.set(section, state);
  const input = $('.address-input input', section);
  input.oninput = () => state.values[state.mode] = input.value;
  $$('.segments button', section).forEach((button, index) => {
    button.onclick = () => { state.mode = index; updateAddress(section); };
  });
  $('.remove', section).onclick = () => { state.branch = null; updateAddress(section); input.focus(); };
  $('.map-link', section).onclick = $('.change', section).onclick = () => openMap(section);
  $$('.tags button', section).forEach(button => button.onclick = () => {
    state.branch = null; state.values[state.mode] = button.textContent.trim();
    updateAddress(section); input.focus();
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
  if (activeSection.dataset.kind === 'origin') $('.sizes button:last-child span').textContent = '30×23×17 см';
  picker.close();
  activeSection.scrollIntoView({block:'center'});
};
$('#continue').onclick = () => {
  const section = $$('.address').find(s => {
    const state = saved.get(s);
    return !(state.mode === 1 && state.branch !== null) && !state.values[state.mode]?.trim();
  });
  if (section) $('.address-input input', section).focus();
};
