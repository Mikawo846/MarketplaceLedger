"""Chronological inventory ledger. All amounts are integer kopecks."""
from collections import deque
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parent
REPORT_SQL = (ROOT / "report.sql").read_text(encoding="utf-8")
CATEGORIES = ("commission", "logistics", "ads")
METRICS = ("qty", "amount", "cost", "fees", "profit", *CATEGORIES)


class Invalid(ValueError):
    pass


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def initialize(db):
    with db:
        db.executescript((ROOT / "schema.sql").read_text(encoding="utf-8"))
        if not db.execute("SELECT 1 FROM product").fetchone():
            db.executescript("BEGIN;\n" + (ROOT / "demo.sql").read_text(encoding="utf-8"))


def check_day(value):
    try:
        if date.fromisoformat(value).isoformat() == value:
            return value
    except (ValueError, TypeError):
        pass
    raise Invalid("Укажите дату в формате ГГГГ-ММ-ДД.")


def money(value, allow_zero=False):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,8}([.,][0-9]{1,2})?", value):
        raise Invalid("Введите сумму до 99 999 999,99 ₽ с точностью до копейки.")
    amount = int(Decimal(value.replace(",", ".")) * 100)
    if amount == 0 and not allow_zero:
        raise Invalid("Цена должна быть больше нуля.")
    return amount


def add(db, data):
    if not isinstance(data, dict) or data.get("kind") not in ("receipt", "sale"):
        raise Invalid("Выберите тип операции.")
    sale = data["kind"] == "sale"
    day = check_day(data.get("day"))
    sku = data.get("sku")
    market = data.get("market") if sale else None
    if not isinstance(sku, str) or (sale and not isinstance(market, str)):
        raise Invalid("Выберите товар и площадку для продажи.")
    qty = data.get("qty")
    if not isinstance(qty, str) or not re.fullmatch("[1-9][0-9]{0,4}", qty):
        raise Invalid("Количество должно быть целым числом от 1 до 99 999.")
    price = money(data.get("price"))
    with db:
        db.execute("BEGIN IMMEDIATE")
        try:
            key = db.execute(
                "INSERT INTO movement(day, sku, market, qty, price) VALUES (?,?,?,?,?)",
                (day, sku, market, int(qty), price),
            ).lastrowid
        except sqlite3.IntegrityError as exc:
            raise Invalid("Неизвестный товар или площадка.") from exc
        if sale:
            db.executemany("INSERT INTO expense VALUES (?,?,?)", [
                (key, k, money(data.get(k, "0"), allow_zero=True)) for k in CATEGORIES
            ])
        # Validate even later sales before committing a backdated operation.
        report(db)
    return key


def margin(profit, revenue):
    if revenue == 0:
        return None
    return str((Decimal(profit) * 100 / revenue).quantize(Decimal("0.01"), ROUND_HALF_UP))


def consume(row, queue, name):
    pending = row["qty"]
    row["parts"] = []
    row["cost"] = 0
    while pending:
        if not queue:
            raise Invalid(f"{name} · {row['day']} · {row['market']}. "
                          f"Для продажи №{row['id']} не хватает {pending} шт. "
                          "Проверьте также более поздние продажи.")
        lot = queue[0]
        used = min(lot["left"], pending)
        row["parts"].append(dict(id=lot["id"], day=lot["day"], qty=used, price=lot["price"]))
        row["cost"] += used * lot["price"]
        pending -= used
        lot["left"] -= used
        if not lot["left"]:
            queue.popleft()
    row["profit"] = row["amount"] - row["cost"] - row["fees"]
    row["margin"] = margin(row["profit"], row["amount"])


def report(db, start="", end=""):
    start = check_day(start) if start else "0001-01-01"
    end = check_day(end) if end else "9999-12-31"
    if start > end:
        raise Invalid("Начало периода позже окончания.")
    names = dict(db.execute("SELECT sku, name FROM product ORDER BY sku"))
    markets = [r[0] for r in db.execute("SELECT DISTINCT market FROM listing ORDER BY market")]
    queues = {sku: deque() for sku in names}
    rows, products, platforms = [], {}, {}
    total = dict.fromkeys(METRICS, 0)
    total["margin"] = None
    turnover = 0
    for record in db.execute(REPORT_SQL, {"end": end}):
        row = dict(record)
        sku, market = row["sku"], row["market"]
        turnover += row["amount"] + row["fees"]
        if turnover > 10**15:  # Bound aggregate amounts for exact transport to JS.
            raise Invalid("Превышен лимит оборота демоверсии.")
        if market:
            consume(row, queues[sku], names[sku])
        else:
            queues[sku].append(dict(id=row["id"], day=row["day"], qty=row["qty"],
                                    left=row["qty"], price=row["price"]))
        if row["day"] < start:
            continue
        rows.append(row)
        if market:
            for group in (total, products.setdefault(sku, {}), platforms.setdefault(market, {})):
                for key in METRICS:
                    group[key] = group.get(key, 0) + row[key]
                group["margin"] = margin(group["profit"], group["amount"])

    stock = {sku: dict(lots=list(q), qty=sum(x["left"] for x in q),
                       value=sum(x["left"] * x["price"] for x in q)) for sku, q in queues.items()}
    return dict(names=names, markets=markets, rows=rows, total=total, products=products,
                platforms=platforms, stock=stock, units=sum(s["qty"] for s in stock.values()),
                value=sum(s["value"] for s in stock.values()))
