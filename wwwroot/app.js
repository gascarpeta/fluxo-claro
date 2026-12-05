const resource = 'entries';
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (cents) => currency.format(cents / 100);
const now = new Date();
const localDay = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
document.querySelector('[name=day]').value = localDay;
document.querySelector('#from').value = localDay.slice(0, 8) + '01';
document.querySelector('#to').value = localDay;

function payload(data) {
  const [units, fraction = ''] = data.get('amount').replace(',', '.').split('.');
  const cents = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return { memo: data.get('memo'), day: data.get('day'), cents: data.get('kind') === 'expense' ? -cents : cents };
}

async function load(cursor = null) {
  const params = new URLSearchParams({ from: $('#from').value, to: $('#to').value });
  if (cursor) params.set('before', cursor);
  const data = await api(resource + '?' + params);
  if (!cursor) $('#rows').replaceChildren();
  for (const item of data.items) {
    const description = item.reversalOf ? 'Estorno · ' + item.memo : item.memo;
    row([item.day.split('-').reverse().join('/'), description, money(item.cents)],
      item.reversalOf || item.reversed ? [] : [['Estornar', resource + '/' + item.id + '/reverse']]);
  }
  for (const key of ['income', 'expense', 'balance']) $('#' + key).textContent = money(data[key]);
  $('#empty').hidden = $('#rows').childElementCount > 0;
  next = data.next;
  more.hidden = next === null;
}

const refresh = () => load();
document.querySelector('#filter').addEventListener('submit', (event) => {
  event.preventDefault();
  run(refresh, event.submitter);
});

const $ = (selector) => document.querySelector(selector);
const message = $('#message');
const form = $('#create');
const submit = form.querySelector('button');
const more = $('#more');
let next = null;
let pending;

async function api(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'A operação falhou. Tente novamente.');
  return data;
}

function row(values, actions) {
  const tr = document.createElement('tr');
  for (const value of values) {
    const td = tr.insertCell();
    td.textContent = value;
  }
  const td = tr.insertCell();
  for (const [label, path] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = 'secondary';
    button.addEventListener('click', () => run(async () => {
      await api(path, {});
      message.textContent = 'Operação concluída.';
      await refresh();
    }, button));
    td.append(button);
  }
  $('#rows').append(tr);
}

async function run(action, button) {
  if (button) button.disabled = true;
  message.textContent = '';
  try { await action(); }
  catch (error) { message.textContent = error.message; }
  finally { if (button) button.disabled = false; }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const body = payload(new FormData(form));
    const signature = JSON.stringify(body);
    if (pending?.signature !== signature) pending = { signature, key: crypto.randomUUID() };
    await api(resource, { ...body, key: pending.key });
    pending = undefined;
    message.textContent = 'Registro criado.';
    await refresh();
  }, submit);
});

more.addEventListener('click', () => run(() => load(next), more));
run(refresh);
