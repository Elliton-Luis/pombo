const { STATE_KEY, getState, saveState, pruneMessages, redisCommand } = require('./_redis.js');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }

  try {
    const state = await getState();
    const before = state.messages.length;
    state.messages = pruneMessages(state.messages, Date.now());
    const removed = before - state.messages.length;

    if (state.messages.length === 0 && before > 0) {
      await redisCommand(['DEL', STATE_KEY]);
    } else if (removed > 0) {
      await saveState(state);
    }

    return res.status(200).json({
      ok: true,
      removed,
      remaining: state.messages.length,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || 'Erro na limpeza.' });
  }
};
