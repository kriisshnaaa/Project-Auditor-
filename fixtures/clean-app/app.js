import cors from 'cors';
import jwt from 'jsonwebtoken';
const options = {origin: 'https://example.invalid', credentials: true};
export const middleware = cors(options);
export const query = 'SELECT * FROM records WHERE id = ?';
export function verifiedClaims(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}
