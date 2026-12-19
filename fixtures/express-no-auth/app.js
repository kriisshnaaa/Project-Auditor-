// Deliberately insecure, never executed.
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
const app = express();
app.use(cors({origin: '*', credentials: true}));
app.get('/records/:id', (req, res) => {
  const query = "SELECT * FROM records WHERE id = " + req.params.id;
  const claims = jwt.decode(req.headers.authorization);
  res.json({query, claims});
});
