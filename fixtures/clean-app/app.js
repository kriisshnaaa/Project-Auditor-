import cors from 'cors';
import jwt from 'jsonwebtoken';
const options = {origin: 'https://example.invalid', credentials: true};
export const middleware = cors(options);
export const query = 'SELECT * FROM records WHERE id = ?';
export function verifiedClaims(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

// Synthetic owner-scoped route; this fixture is not executed.
import express from 'express';
const app = express();
app.get('/invoices/:id', requireLogin, async (req, res) => {
  const item = await db.invoice.findUnique({where: {id: req.params.id, ownerId: req.user.id}});
  res.json(item);
});
