const crypto = require('node:crypto');
const { getState, saveState, pruneMessages } = require('./_redis.js');

const MAX_TEXT_LENGTH = 2000;

function normalizeRole(rawRole) {
  if (!rawRole) return '';
  let decoded = String(rawRole);
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Mantém original se não for URI-encoded
  }
  const lower = decoded.trim().toLowerCase();
  if (lower === 'mãe' || lower === 'mae' || lower === 'mã£e') return 'Mãe';
  if (lower === 'filho') return 'Filho';
  return '';
}

function getRolePin(role) {
  if (role === 'Mãe') return process.env.PIN_MAE || '';
  if (role === 'Filho') return process.env.PIN_FILHO || '';
  return '';
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = async function handler(req, res) {
  if (!process.env.PIN_MAE || !process.env.PIN_FILHO) {
    return res.status(500).json({ error: 'PIN_MAE ou PIN_FILHO não configurados.' });
  }

  const rawRole = req.headers['x-chat-role'] || req.query?.role || req.body?.sender || '';
  const role = normalizeRole(rawRole);
  const expectedPin = getRolePin(role);
  const providedPin = req.headers['x-chat-pin'] || req.query?.pin || req.body?.pin || '';

  if (!expectedPin || !timingSafeMatch(String(providedPin).trim(), expectedPin)) {
    return res.status(401).json({ error: 'Senha incorreta.' });
  }

  try {
    if (req.method === 'GET') {
      if (req.query?.verify === '1') {
        return res.status(200).json({ ok: true });
      }

      const since = Number(req.query?.since || 0);
      const otherRole = role === 'Mãe' ? 'Filho' : 'Mãe';
      const state = await getState();

      // Só grava no Redis quando realmente há mensagem não lida do outro lado
      if (req.query?.seen === '1') {
        const latestOtherAt = state.messages
          .filter((m) => m.sender === otherRole)
          .reduce((max, m) => Math.max(max, m.createdAt), 0);

        if (latestOtherAt > (state.read[role] || 0)) {
          state.read[role] = Date.now();
          await saveState(state);
        }
      }

      const messages = state.messages.filter((msg) => msg && msg.createdAt > since);
      const otherLastReadAt = Number(state.read[otherRole] || 0);

      return res.status(200).json({ messages, otherLastReadAt });
    }

    if (req.method === 'POST') {
      const { sender, text } = req.body || {};

      if (sender !== role) {
        return res.status(400).json({ error: 'Remetente inválido.' });
      }

      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (!cleanText || cleanText.length > MAX_TEXT_LENGTH) {
        return res.status(400).json({ error: 'Mensagem inválida.' });
      }

      const now = Date.now();
      const message = {
        id: crypto.randomUUID(),
        sender,
        text: cleanText,
        createdAt: now,
      };

      const state = await getState();
      state.messages = pruneMessages([...state.messages, message], now);
      state.read[role] = now;
      await saveState(state);

      return res.status(201).json({ message });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || 'Erro interno.' });
  }
};
