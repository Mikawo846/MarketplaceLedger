"use strict";
const $ = selector => document.querySelector(selector);
const icons = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  list: "M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11",
  box: "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  plus: "M12 5v14M5 12h14", close: "M6 6l12 12M6 18L18 6", down: "M6 9l6 6 6-6",
  next: "M9 6l6 6-6 6", arrow: "M6 18L18 6M7 6h11v11",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4M16 3v4",
  trend: "M2 18l7-7 4 4 8-10m-7 0h7v7",
  wallet: "M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8M21 12h-5v4h5z",
  receipt: "M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 10h6M9 14h4"
};
function icon(key) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach(node => node.innerHTML = icon(node.dataset.icon));
const num = new Intl.NumberFormat("ru-RU", {minimumFractionDigits: 0, maximumFractionDigits: 0});
function rub(n) {
  const cents = Math.abs(n) % 100;
  const whole = num.format(Math.floor(Math.abs(n) / 100)).replace(/^(\d)(\d{3})$/, "$1 $2");
  return `${n < 0 ? "−" : ""}${whole}${cents ? "," + String(cents).padStart(2, "0") : ""} ₽`;
}
const pct = n => n == null ? "—" : n.replace(".", ",") + " %";
const date = day => day.split("-").reverse().join(".");
const tone = n => n < 0 ? "negative" : "positive";
const titles = {overview: "Финансовый обзор", operations: "Журнал операций", stock: "Складские остатки"};
const categories = [["commission", "Комиссия", "#6855df"], ["ads", "Реклама", "#f7a94c"], ["logistics", "Логистика", "#39bca5"]];
let data, start = "", end = "", page = "overview", group = "products", kind = "all";
let revision = 0, timer;
const endLabel = () => end ? `на ${date(end)}` : "после всех операций";
function rangeLabel() {
  if (start && end) return `${date(start)} — ${date(end)}`;
  return start ? `С ${date(start)}` : end ? `По ${date(end)}` : "Весь период";
}
function alertIn(form, message) {
  const node = form.querySelector('[role="alert"]');
  node.textContent = message;
  node.hidden = !message;
  if (message) form.closest("dialog").scrollTop = form.scrollHeight;
}
async function request(path, options) {
  const response = await fetch(path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Запрос отклонён.");
  return payload;
}
async function load() {
  const current = ++revision;
  $("#error").hidden = true;
  $("#content").setAttribute("aria-busy", "true");
  try {
    const result = await request("/api/report?" + new URLSearchParams({start, end}));
    if (current !== revision) return;
    data = result;
    $("#create").disabled = false;
    render();
  } catch {
    if (current !== revision) return;
    data = null;
    $("#create").disabled = true;
    $("#error").textContent = "Не удалось обновить отчёт. Проверьте подключение к локальному серверу.";
    $("#error").hidden = false;
    $("#content").innerHTML = '<button class="outline" id="retry">Повторить</button>';
    $("#retry").onclick = load;
  } finally {
    if (current === revision) $("#content").removeAttribute("aria-busy");
  }
}
function toggle(attr, values, active) {
  return `<div class="switch">${Object.entries(values).map(([k,v]) =>
    `<button data-${attr}="${k}" aria-pressed="${active === k}">${v}</button>`).join("")}</div>`;
}
function card(label, value, note, glyph, action, css) {
  return `<button class="panel kpi ${css}" data-action="${action}">
    <span class="row"><i>${icon(glyph)}</i>${label}${icon("arrow")}</span>
    <strong>${rub(value)}</strong><small>${note}</small></button>`;
}
function name(key) {
  if (data.names[key]) return `<span class="row"><b class="sku">${key}</b>${data.names[key]}</span>`;
  return `<span class="market ${key}">${key}</span>`;
}
function split() {
  const rows = Object.entries(data.platforms).sort((a,b) => b[1].amount - a[1].amount);
  const max = rows[0][1].amount;
  return `<section class="panel graph"><h2>Выручка по площадкам</h2>
    <div class="legend"><span>Себестоимость</span><span>Расходы</span><span>Прибыль</span></div>
    ${rows.map(([key,g]) => `<button class="bar-row" data-market="${key}">
      <span class="between">${name(key)}<b>${rub(g.amount)}</b></span>
      <span class="stack" style="width:${g.amount / max * 100}%">${g.profit < 0 ?
        '<i class="loss" style="width:100%"></i>' :
        [g.cost, g.fees, g.profit].map(n => `<i style="width:${100 * n / g.amount}%"></i>`).join("")}</span>
      <span class="between info"><span>Расходы ${rub(g.fees)}</span><b class="${tone(g.profit)}">${g.profit < 0 ? "Убыток" : "Прибыль"} ${rub(Math.abs(g.profit))}</b></span>
    </button>`).join("")}</section>`;
}
function donut(t) {
  let angle = 0;
  const stops = categories.map(([k,,color]) => {
    const from = angle;
    if (t.fees) angle += t[k] * 360 / t.fees;
    return `${color} ${from}deg ${angle}deg`;
  });
  return `<section class="panel graph"><div class="between"><h2>Структура расходов</h2>
    <button class="link" data-action="fees">Детали ${icon("next")}</button></div>
    <div class="donut-wrap">
      <div class="donut" style="background:${t.fees ? `conic-gradient(${stops})` : "#eef0f6"}">
        <div><small>Всего</small><b>${rub(t.fees)}</b></div>
      </div>
      <div class="legend-list">${categories.map(([k,label,c]) =>
        `<div class="between"><span style="--color:${c}">${label}</span><b>${rub(t[k])}</b></div>`).join("")}</div>
    </div></section>`;
}
function table(headers, rows, footer = "") {
  return `<div class="scroll"><table><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody>${footer ? `<tfoot>${footer}</tfoot>` : ""}</table></div>`;
}
function summaryRow(key, g) {
  return `<tr ${key ? `data-${group === "products" ? "sku" : "market"}="${key}"` : ""}>
    <td>${key ? `<button>${name(key)}</button>` : "Итого"}</td>
    <td>${g.qty}</td><td>${rub(g.amount)}</td><td>${rub(g.cost)}</td><td>${rub(g.fees)}</td>
    <td class="${tone(g.profit)}"><b>${rub(g.profit)}</b></td><td>${pct(g.margin)}</td><td>${key ? icon("next") : ""}</td></tr>`;
}
function overview() {
  const t = data.total;
  return `<div class="cards">
    ${card("Прибыль", t.profit, `Маржинальность <b>${pct(t.margin)}</b>`, "trend", "profit", "hero")}
    ${card("Выручка", t.amount, `Продано ${t.qty} шт.`, "wallet", "amount", "purple")}
    ${card("Расходы", t.fees, t.amount ? pct((100*t.fees/t.amount).toFixed(2)) + " от выручки" : "Нет продаж", "receipt", "fees", "orange")}
    ${card("В остатках", data.value, `${data.units} шт. ${endLabel()}`, "box", "stock", "green")}
    </div>` + (t.qty ? `<div class="graphs">${split()}${donut(t)}</div>
    <section class="panel">
      <div class="between heading"><h2>Показатели продаж</h2>
      ${toggle("group", {products: "По товарам", platforms: "По площадкам"}, group)}</div>
      ${table([group === "products" ? "Товар" : "Площадка", "Шт.", "Выручка", "Себест. FIFO", "Расходы", "Прибыль", "Маржа, %", ""],
        Object.entries(data[group]).sort((a,b) => b[1].profit - a[1].profit).map(([key,g]) => summaryRow(key,g)).join(""),
        summaryRow(null,t))}
    </section>` : `<section class="panel empty">За этот период продаж нет. Остатки рассчитаны на конец периода.</section>`);
}
function operations() {
  const rows = [...data.rows].reverse().filter(r => kind === "all" || (r.market ? "sale" : "receipt") === kind);
  return `<section class="panel"><div class="between heading"><h2>Операции · ${rows.length}</h2>
    ${toggle("kind", {all:"Все", receipt:"Поступления", sale:"Продажи"}, kind)}</div>
    ${rows.length ? table(["Дата", "Операция", "Товар", "Площадка", "Шт.", "Цена", "Сумма", "Прибыль", ""],
      rows.map(r => `<tr data-id="${r.id}"><td><button>${date(r.day)}</button></td>
        <td>${r.market ? "Продажа" : "Поступление"} №${r.id}</td><td>${data.names[r.sku]}</td>
        <td>${r.market ? name(r.market) : "—"}</td><td>${r.qty}</td><td>${rub(r.price)}</td><td>${rub(r.amount)}</td>
        <td class="${tone(r.profit)}">${r.market ? rub(r.profit) : "—"}</td><td>${icon("next")}</td></tr>`).join("")) :
      '<p class="empty">В выбранном периоде таких операций нет.</p>'}
  </section>`;
}
function stock() {
  return `<section class="panel"><div class="between heading"><h2>Остатки ${endLabel()}</h2>
    <b>${data.units} шт. · ${rub(data.value)}</b></div>
    ${table(["Товар", "Открытых партий", "Остаток, шт.", "Стоимость по закупке", ""],
      Object.entries(data.stock).map(([sku,s]) =>
      `<tr data-lots="${sku}"><td><button>${name(sku)}</button></td><td>${s.lots.length}</td><td>${s.qty}</td>
      <td><b>${rub(s.value)}</b></td><td>${icon("next")}</td></tr>`).join(""))}</section>
    <p>Остаток общий для Ozon и WB. Выберите товар, чтобы увидеть оставшиеся партии в порядке списания FIFO.</p>`;
}
function render() {
  $("#title").textContent = titles[page];
  $("#range").textContent = rangeLabel();
  $("#clear").hidden = !(start || end);
  document.querySelectorAll("nav button").forEach(el => el.setAttribute("aria-pressed", el.dataset.page === page));
  if (data) $("#content").innerHTML = {overview, operations, stock}[page]();
}
function pair(label, value) {
  return `<div class="between line"><span>${label}</span><b>${value}</b></div>`;
}
function calculation(r) {
  const sale = !!r.market;
  return `<details open>
    <summary>${date(r.day)} · ${data.names[r.sku]} · ${r.market || "Поступление"} №${r.id}</summary>
    ${pair(`${r.qty} шт. × ${rub(r.price)}`, rub(r.amount))}
    ${sale ? `<h3>Списание по FIFO</h3>${r.parts.map(lot =>
      pair(`№${lot.id} от ${date(lot.day)} · ${lot.qty} × ${rub(lot.price)}`, rub(lot.qty * lot.price))).join("")}
    ${pair("Себестоимость", rub(r.cost))}
    <h3>Расходы на продажу</h3>${categories.map(([k,label]) => pair(label,rub(r[k]))).join("")}
    ${pair("Всего расходов", rub(r.fees))}
    <div class="formula">${pair("Прибыль", rub(r.profit))}
      ${rub(r.amount)} − ${rub(r.cost)} − ${rub(r.fees)} · Маржа ${pct(r.margin)}</div>` : ""}
    <small>Запись создана ${r.recorded_at} UTC</small></details>`;
}
function showDetails(d) {
  let title, html;
  if (d.lots) {
    title = data.names[d.lots] + " · партии";
    const s = data.stock[d.lots];
    html = `<p>Остаток ${endLabel()} · ${s.qty} шт.</p>` + s.lots.map(l =>
      pair(`№${l.id} от ${date(l.day)} · ${l.left} из ${l.qty} шт. × ${rub(l.price)}`, rub(l.left*l.price))).join("") +
      pair("Стоимость остатка", rub(s.value));
  } else if (d.id) {
    title = "Операция №" + d.id;
    html = calculation(data.rows.find(r => r.id === Number(d.id)));
  } else {
    title = d.sku ? data.names[d.sku] : d.market || {fees:"Расходы", amount:"Выручка", profit:"Прибыль"}[d.action];
    const g = d.sku ? data.products[d.sku] : d.market ? data.platforms[d.market] : data.total;
    const rows = data.rows.filter(r => r.market && (!d.sku || r.sku === d.sku) && (!d.market || r.market === d.market));
    html = `<p>${rangeLabel()} · Продаж в журнале — ${rows.length}</p>
      <div class="formula">${pair("Прибыль", rub(g.profit))}
      ${rub(g.amount)} − ${rub(g.cost)} (FIFO) − ${rub(g.fees)} (расходы)</div>
      ${rows.map(calculation).join("")}`;
  }
  $("#detail-title").textContent = title;
  $("#detail-content").innerHTML = html;
  $("#details").showModal();
  $("#details").scrollTop = 0;
}
document.addEventListener("click", event => {
  const node = event.target.closest("[data-close], [data-page], [data-group], [data-kind], [data-action], [data-sku], [data-market], [data-id], [data-lots]");
  if (!node) return;
  const d = node.dataset;
  if ("close" in d) return node.closest("dialog").close();
  if (d.page || d.action === "stock") page = d.page || "stock";
  else if (d.group) group = d.group;
  else if (d.kind) kind = d.kind;
  else return showDetails(d);
  render();
});

const dates = $("#dates"), entry = $("#entry");
$("#period").onclick = () => {
  dates.elements.start.value = start;
  dates.elements.end.value = end;
  alertIn(dates, "");
  $("#filter").showModal();
};
function setRange(first, last) {
  if (first && last && first > last) return alertIn(dates, "Начало периода позже окончания.");
  start = first;
  end = last;
  $("#filter").close();
  load();
}
$("#clear").onclick = $("#all").onclick = () => setRange("", "");
dates.onsubmit = event => {
  event.preventDefault();
  setRange(dates.elements.start.value, dates.elements.end.value);
};
function changeKind() {
  const sale = entry.elements.kind.value === "sale";
  $("#sale").disabled = $("#sale").hidden = !sale;
  $("#price-label").textContent = sale ? "Цена продажи, ₽/шт." : "Закупочная цена, ₽/шт.";
}
entry.oninput = () => alertIn(entry, "");
$("#kinds").onchange = changeKind;
$("#create").onclick = () => {
  entry.reset();
  changeKind();
  alertIn(entry, "");
  entry.elements.sku.replaceChildren(...Object.entries(data.names).map(([sku,n]) => new Option(n, sku)));
  entry.elements.market.replaceChildren(...data.markets.map(n => new Option(n, n)));
  const today = new Date();
  const localDay = new Date(today - today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  entry.elements.day.value = end || data.rows.at(-1)?.day || start || localDay;
  $("#editor").showModal();
};
entry.onsubmit = async event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(entry));
  $("#save").disabled = true;
  alertIn(entry, "");
  try {
    const {id} = await request("/api/movements", {
      method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(values)
    });
    $("#editor").close();
    const outside = (start && values.day < start) || (end && values.day > end);
    if (outside) start = end = "";
    kind = "all";
    await load();
    clearTimeout(timer);
    $("#toast").textContent = `Операция №${id} сохранена` + (outside ? " · Показан весь период" : "");
    $("#toast").hidden = false;
    timer = setTimeout(() => $("#toast").hidden = true, 4000);
  } catch (error) {
    alertIn(entry, error instanceof TypeError ? "Нет ответа сервера. Проверьте журнал перед повторной записью." : error.message);
  } finally {
    $("#save").disabled = false;
  }
};
load();
