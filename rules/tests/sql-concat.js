// ruleid: ai.sql-concat
db.query('SELECT * FROM records WHERE id = ' + req.params.id);
// ok: ai.sql-concat
db.query('SELECT * FROM records WHERE id = ?', [req.params.id]);
// ok: ai.sql-concat
console.log('Record ' + req.params.id);
