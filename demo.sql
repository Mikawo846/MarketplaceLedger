INSERT INTO product VALUES ('A','Товар А'), ('B','Товар Б');
INSERT INTO listing VALUES
    ('Ozon','oz-001','A'), ('WB','wb-101','A'),
    ('Ozon','oz-002','B'), ('WB','wb-102','B');

INSERT INTO movement(id, day, sku, market, qty, price) VALUES
    (1,'2025-12-01','A',NULL,1,80000),
    (2,'2025-12-03','A',NULL,3,100000),
    (3,'2025-12-04','B',NULL,5,60000),
    (4,'2025-12-05','A','Ozon',2,150000),
    (5,'2025-12-06','A','WB',1,150000),
    (6,'2025-12-07','B','Ozon',2,120000);
INSERT INTO expense VALUES
    (4,'commission',30000),(4,'logistics',10000),(4,'ads',15000),
    (5,'commission',15000),(5,'logistics',5000),(5,'ads',10000),
    (6,'commission',24000),(6,'logistics',12000),(6,'ads',8000);
