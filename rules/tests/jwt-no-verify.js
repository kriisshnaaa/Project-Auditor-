// ruleid: ai.jwt-no-verify
jwt.decode(token);
// ok: ai.jwt-no-verify
jwt.verify(token, process.env.JWT_SECRET);
