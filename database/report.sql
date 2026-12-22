SELECT s.*, e.commission, e.logistics, e.ads, s.qty*s.price AS revenue,
       SUM(a.qty*r.price) AS cost
FROM sales s JOIN expenses e ON e.sale_id=s.id
JOIN fifo_allocations a ON a.sale_id=s.id
JOIN receipts r ON r.id=a.receipt_id
WHERE s.date BETWEEN ? AND ?
GROUP BY s.id,s.date,s.product,s.qty,s.price,s.market,e.commission,e.logistics,e.ads
ORDER BY s.date,s.id
