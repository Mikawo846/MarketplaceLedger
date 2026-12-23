CREATE TABLE IF NOT EXISTS product (
    sku TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listing (
    market TEXT NOT NULL CHECK(market IN ('Ozon','WB')),
    external_id TEXT NOT NULL,
    sku TEXT NOT NULL REFERENCES product(sku),
    PRIMARY KEY (market, external_id),
    UNIQUE (market, sku)
);

-- A null marketplace denotes a receipt. A sale uses a known listing.
CREATE TABLE IF NOT EXISTS movement (
    id INTEGER PRIMARY KEY,
    day TEXT NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sku TEXT NOT NULL REFERENCES product(sku),
    market TEXT,
    qty INTEGER NOT NULL CHECK(qty > 0),
    price INTEGER NOT NULL CHECK(price > 0),
    FOREIGN KEY (market, sku) REFERENCES listing(market, sku)
);
CREATE INDEX IF NOT EXISTS chronology ON movement(day, (market IS NOT NULL), id);

CREATE TABLE IF NOT EXISTS expense (
    sale_id INTEGER NOT NULL REFERENCES movement(id),
    category TEXT NOT NULL CHECK(category IN ('commission','logistics','ads')),
    amount INTEGER NOT NULL CHECK(amount >= 0),
    PRIMARY KEY (sale_id, category)
);
