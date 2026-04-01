// ─────────────────────────────────────────────
//  portal-routes.js — adicionar ao mape-server
//  Uso: const portalRoutes = require('./portal-routes');
//       app.use('/api/portal', portalRoutes);
// ─────────────────────────────────────────────

const express = require('express');
const router  = express.Router();
const fetch   = require('node-fetch');

const CU_TOKEN = process.env.CLICKUP_API_TOKEN; // já está no seu .env do Render
const CU_BASE  = 'https://api.clickup.com/api/v2';

// ── Mapeamento de tags → formato ──
function tagsToFormat(tags) {
  if (!tags || !tags.length) return 'Feed';
  const names = tags.map(t => t.name.toLowerCase());
  if (names.some(n => n.includes('reels')))    return 'Reels';
  if (names.some(n => n.includes('stories')))  return 'Stories';
  if (names.some(n => n.includes('carrossel'))) return 'Carrossel';
  if (names.some(n => n.includes('linkedin'))) return 'LinkedIn';
  return 'Feed';
}

// ── Mapeamento de status ClickUp → portal ──
function cuStatusToPortal(status) {
  const s = (status || '').toLowerCase();
  if (s === 'aprovado')  return 'aprovado';
  if (s === 'ajustando') return 'revisao';
  return 'aguardando';
}

// ────────────────────────────────────────────
//  GET /api/portal/tasks/:listId
//  Retorna tasks com status "aprovação cliente"
// ────────────────────────────────────────────
router.get('/tasks/:listId', async (req, res) => {
  try {
    const url = `${CU_BASE}/list/${req.params.listId}/task`
      + `?statuses[]=aprovação cliente`
      + `&statuses[]=aprovado`
      + `&statuses[]=ajustando`
      + `&include_closed=false`
      + `&order_by=due_date`;

    const response = await fetch(url, {
      headers: { 'Authorization': CU_TOKEN }
    });

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: err });
    }

    const data = await response.json();

    const tasks = (data.tasks || []).map(t => {
      // Extrai horário do nome se houver (ex: "CICM - Card 01 (09:00)")
      const timeMatch = t.name.match(/\((\d{2}:\d{2})\)/);
      const time = timeMatch ? timeMatch[1] : null;

      // Attachment mais recente (imagem ou vídeo)
      const attachments = (t.attachments || []).map(a => ({
        id:   a.id,
        name: a.title,
        type: (a.mimetype || '').startsWith('video') ? 'video' : 'image',
        // Proxied para contornar auth do ClickUp
        url:  `/api/portal/attachment?url=${encodeURIComponent(a.url)}`
      }));

      return {
        id:          t.id,
        title:       t.name.replace(/\s*\(\d{2}:\d{2}\)/, '').trim(),
        legenda:     t.description || '',
        dueDate:     t.due_date
                       ? new Date(parseInt(t.due_date)).toISOString().split('T')[0]
                       : null,
        time:        time,
        format:      tagsToFormat(t.tags),
        status:      cuStatusToPortal(t.status ? t.status.status : ''),
        comment:     '', // preenchido via /comments se necessário
        attachments: attachments,
        url:         t.url
      };
    });

    res.json({ tasks });

  } catch (e) {
    console.error('[portal/tasks]', e);
    res.status(500).json({ error: e.message });
  }
});

// ────────────────────────────────────────────
//  PATCH /api/portal/tasks/:taskId/approve
//  Marca como aprovado no ClickUp
// ────────────────────────────────────────────
router.patch('/tasks/:taskId/approve', async (req, res) => {
  try {
    const r = await fetch(`${CU_BASE}/task/${req.params.taskId}`, {
      method:  'PUT',
      headers: { 'Authorization': CU_TOKEN, 'Content-Type': 'application/json' },
      body:    JSON.stringify({ status: 'aprovado' })
    });

    if (!r.ok) return res.status(r.status).json({ error: await r.text() });
    res.json({ ok: true });

  } catch (e) {
    console.error('[portal/approve]', e);
    res.status(500).json({ error: e.message });
  }
});

// ────────────────────────────────────────────
//  POST /api/portal/tasks/:taskId/revision
//  Muda status para "ajustando" + posta comentário
// ────────────────────────────────────────────
router.post('/tasks/:taskId/revision', async (req, res) => {
  try {
    const { comment } = req.body;

    // 1. Atualiza status
    await fetch(`${CU_BASE}/task/${req.params.taskId}`, {
      method:  'PUT',
      headers: { 'Authorization': CU_TOKEN, 'Content-Type': 'application/json' },
      body:    JSON.stringify({ status: 'ajustando' })
    });

    // 2. Posta comentário na tarefa
    await fetch(`${CU_BASE}/task/${req.params.taskId}/comment`, {
      method:  'POST',
      headers: { 'Authorization': CU_TOKEN, 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        comment_text: `💬 *Ajuste solicitado pelo cliente:*\n\n${comment}`
      })
    });

    res.json({ ok: true });

  } catch (e) {
    console.error('[portal/revision]', e);
    res.status(500).json({ error: e.message });
  }
});

// ────────────────────────────────────────────
//  GET /api/portal/attachment?url=...
//  Proxy de anexos (ClickUp exige auth no URL)
// ────────────────────────────────────────────
router.get('/attachment', async (req, res) => {
  try {
    const targetUrl = decodeURIComponent(req.query.url || '');
    if (!targetUrl) return res.status(400).json({ error: 'url obrigatório' });

    const r = await fetch(targetUrl, {
      headers: { 'Authorization': CU_TOKEN }
    });

    if (!r.ok) return res.status(r.status).send('Erro ao buscar anexo');

    res.set('Content-Type',  r.headers.get('content-type') || 'application/octet-stream');
    res.set('Cache-Control', 'public, max-age=3600');
    r.body.pipe(res);

  } catch (e) {
    console.error('[portal/attachment]', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
