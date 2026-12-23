-- One row per movement, including all history before the first visible day.
SELECT m.id, m.day, m.recorded_at, m.sku, m.market, m.qty, m.price,
       m.qty * m.price AS amount,
       COALESCE(SUM(e.amount), 0) AS fees,
       SUM(CASE WHEN e.category = 'commission' THEN e.amount ELSE 0 END) AS commission,
       SUM(CASE WHEN e.category = 'logistics' THEN e.amount ELSE 0 END) AS logistics,
       SUM(CASE WHEN e.category = 'ads' THEN e.amount ELSE 0 END) AS ads
FROM movement m LEFT JOIN expense e ON e.sale_id = m.id
WHERE m.day <= :end
GROUP BY m.id
ORDER BY m.day, (m.market IS NOT NULL), m.id;
