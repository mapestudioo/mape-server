const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();
const PORT = process.env.PORT || 3000;
const CLICKUP_API_KEY = process.env.CLICKUP_API_KEY;

app.use(cors());
app.use(express.json());

// ── HEALTH CHECK ──
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Mapê · ClickUp Bridge' });
});

// ── HELPER ──
async function cu(path) {
  const r = await fetch(`https://api.clickup.com/api/v2${path}`, {
    headers: { 'Authorization': CLICKUP_API_KEY }
  });
  if (!r.ok) throw new Error(`ClickUp ${r.status}: ${path}`);
  return r.json();
}

// ── TIME ──
const TEAM = {
  '194623585': { name:'Letícia',   role:'Diretoria',          color:'#534AB7', initials:'LE' },
  '106154074': { name:'Celeste',   role:'Designer',           color:'#D85A30', initials:'CN' },
  '236696954': { name:'Bárbara',   role:'Sup/Atendimento',    color:'#1D9E75', initials:'BB' },
  '106167374': { name:'Mika',      role:'Sup/Atendimento',    color:'#EF9F27', initials:'MH' },
  '106149359': { name:'Hime',      role:'Motion/Finalização', color:'#7F77DD', initials:'HN' },
  '106167375': { name:'Tábata',    role:'Social Media',       color:'#185FA5', initials:'TT' },
};

// ── CLIENTES ──
const CLIENTS = [
  { name:'CICM',        spaceId:'901310782999', color:'#534AB7', bg:'#EEEDFE' },
  { name:'ASG',         spaceId:'901310809766', color:'#1A8F68', bg:'#E1F5EE' },
  { name:'UNICAP',      spaceId:'901310782803', color:'#B87214', bg:'#FEF3E2' },
  { name:'INTERVIDRO',  spaceId:'901310810578', color:'#1A5FA0', bg:'#E8F1FB' },
  { name:'JOGUE LIMPO', spaceId:'901311061310', color:'#C44E22', bg:'#FCEEE8' },
  { name:'NÚCLEO',      spaceId:'901311061431', color:'#2C2C2A', bg:'#F1EFE8' },
  { name:'ÓGA',         spaceId:'901313701942', color:'#D85A30', bg:'#FCEEE8' },
  { name:'ULTRAMEGA',   spaceId:'901313701948', color:'#185FA5', bg:'#E8F1FB' },
  { name:'FINESTRA',    spaceId:'901313701962', color:'#534AB7', bg:'#EEEDFE' },
  { name:'LUZ DA VIDA', spaceId:'901313702009', color:'#1A7A52', bg:'#E1F5EE' },
  { name:'LIVING',      spaceId:'901311175419', color:'#B87214', bg:'#FEF3E2' },
  { name:'GOVERNO',     spaceId:'901312565839', color:'#2C2C2A', bg:'#F1EFE8' },
  { name:'MARIM',       spaceId:'901310782630', color:'#7F77DD', bg:'#EEEDFE' },
  { name:'PSS',         spaceId:'901311576178', color:'#378ADD', bg:'#E8F1FB' },
  { name:'TMC',         spaceId:'901313193760', color:'#EF9F27', bg:'#FEF3E2' },
  { name:'POCKET',      spaceId:'901313706460', color:'#D85A30', bg:'#FCEEE8' },
];

const MONTHS = {
  '01':'Janeiro','02':'Fevereiro','03':'Março','04':'Abril',
  '05':'Maio','06':'Junho','07':'Julho','08':'Agosto',
  '09':'Setembro','10':'Outubro','11':'Novembro','12':'Dezembro'
};

// ── STATUS ──
const STATUS_MAP = {
  'produção de texto':    { group:'producao',   label:'Produção de texto',  color:'#185FA5' },
  'criação de arte':      { group:'producao',   label:'Criação de arte',    color:'#7F77DD' },
  'criação da arte':      { group:'producao',   label:'Criação de arte',    color:'#7F77DD' },
  'ajustando':            { group:'producao',   label:'Ajustando',          color:'#EF9F27' },
  'em análise':           { group:'producao',   label:'Em análise',         color:'#EF9F27' },
  'entrada':              { group:'producao',   label:'Entrada',            color:'#B0ADA6' },
  'em aprovação cliente': { group:'aprovacao',  label:'Em aprov. cliente',  color:'#D85A30' },
  'aprovado':             { group:'aprovado',   label:'Aprovado',           color:'#1D9E75' },
  'publicado':            { group:'publicado',  label:'Publicado',          color:'#1A7A52' },
  'complete':             { group:'aprovado',   label:'Aprovado',           color:'#1D9E75' },
  'closed':               { group:'publicado',  label:'Publicado',          color:'#1A7A52' },
};

function stInfo(s) {
  return STATUS_MAP[(s||'').toLowerCase()] || { group:'outros', label:s||'—', color:'#888' };
}

// ── BUSCA TASKS DE UM SPACE ──
async function spaceTasks(spaceId, monthLabel) {
  try {
    const [fd, ld] = await Promise.all([
      cu(`/space/${spaceId}/folder?archived=false`),
      cu(`/space/${spaceId}/list?archived=false`)
    ]);
    const lists = [...(ld.lists||[])];
    for (const f of (fd.folders||[])) {
      try {
        const fl = await cu(`/folder/${f.id}/list?archived=false`);
        lists.push(...(fl.lists||[]));
      } catch(e){}
    }
    const monthLists = lists.filter(l =>
      l.name.toLowerCase().includes(monthLabel.toLowerCase()) && l.name.includes('2026')
    );
    const tasks = [];
    for (const list of monthLists) {
      try {
        const td = await cu(`/list/${list.id}/task?archived=false&include_closed=true&subtasks=false`);
        for (const t of (td.tasks||[])) {
          const si = stInfo(t.status?.status||'');
          tasks.push({
            id: t.id,
            name: t.name,
            status: t.status?.status||'',
            statusLabel: si.label,
            statusColor: si.color,
            statusGroup: si.group,
            list: list.name,
            assignees: (t.assignees||[]).map(a => ({
              id: String(a.id),
              name: TEAM[String(a.id)]?.name || a.username || a.email.split('@')[0],
              role: TEAM[String(a.id)]?.role || '',
              color: TEAM[String(a.id)]?.color || a.color || '#888',
              initials: TEAM[String(a.id)]?.initials || a.initials || (a.username||'').slice(0,2).toUpperCase(),
            })),
            dueDate: t.due_date ? parseInt(t.due_date) : null,
            dateUpdated: t.date_updated ? parseInt(t.date_updated) : null,
            isExtra: /extra/i.test(t.name),
            url: t.url,
          });
        }
      } catch(e){}
    }
    return tasks;
  } catch(e) { return []; }
}

// ── /api/dashboard ──
app.get('/api/dashboard', async (req, res) => {
  const month = req.query.month || '04';
  const monthLabel = MONTHS[month] || 'Abril';

  try {
    // Busca todos os clientes em paralelo
    const results = await Promise.all(
      CLIENTS.map(c =>
        spaceTasks(c.spaceId, monthLabel)
          .then(tasks => tasks.map(t => ({ ...t, client:c.name, clientColor:c.color, clientBg:c.bg })))
      )
    );
    const tasks = results.flat();

    // Agrega
    const stats = { total:tasks.length, producao:0, aprovacao:0, aprovados:0, publicados:0, extras:0 };
    const byClient = {};
    const byPerson = {};
    const byStatus = {};
    const now = Date.now();

    tasks.forEach(t => {
      const g = t.statusGroup;
      if (g==='producao')  stats.producao++;
      if (g==='aprovacao') stats.aprovacao++;
      if (g==='aprovado')  stats.aprovados++;
      if (g==='publicado') stats.publicados++;
      if (t.isExtra)       stats.extras++;

      // Por cliente
      if (!byClient[t.client]) byClient[t.client] = {
        name:t.client, color:t.clientColor, bg:t.clientBg,
        total:0, producao:0, aprovacao:0, aprovados:0, publicados:0, extras:0
      };
      const c = byClient[t.client];
      c.total++; c[g]++;
      if (t.isExtra) c.extras++;

      // Por pessoa
      t.assignees.forEach(a => {
        if (!byPerson[a.id]) byPerson[a.id] = {
          ...a, total:0, producao:0, aprovacao:0, aprovados:0, publicados:0,
          jobs:[], atrasados:0
        };
        const p = byPerson[a.id];
        p.total++; p[g]++;
        if (t.isExtra) p.extras = (p.extras||0)+1;
        if (t.dueDate && t.dueDate < now && !['aprovado','publicado'].includes(g)) p.atrasados++;
        p.jobs.push({ name:t.name, client:t.client, status:t.statusLabel, url:t.url, dueDate:t.dueDate });
      });

      // Por status
      byStatus[t.statusLabel] = (byStatus[t.statusLabel]||0) + 1;
    });

    // Alertas
    const alerts = {
      emAprovacao: tasks.filter(t => t.statusGroup==='aprovacao'),
      atrasados:   tasks.filter(t => t.dueDate && t.dueDate < now && !['aprovado','publicado'].includes(t.statusGroup)),
      extras:      tasks.filter(t => t.isExtra),
    };

    // Comparativo meses anteriores (jobs aprovados+publicados)
    const prevMonths = [];
    for (let m = 1; m <= parseInt(month); m++) {
      const mm = String(m).padStart(2,'0');
      const ml = MONTHS[mm];
      if (mm === month) { prevMonths.push({ month:ml, monthNum:mm, total:tasks.length, aprovados:stats.aprovados+stats.publicados }); continue; }
      // Busca rápida só para contagem
      try {
        const pr = await Promise.all(CLIENTS.map(c => spaceTasks(c.spaceId, ml).then(tt => tt.length)));
        prevMonths.push({ month:ml, monthNum:mm, total:pr.reduce((a,b)=>a+b,0), aprovados:0 });
      } catch(e) { prevMonths.push({ month:ml, monthNum:mm, total:0, aprovados:0 }); }
    }

    res.json({
      ok: true,
      data: {
        month: monthLabel,
        monthNum: month,
        generatedAt: new Date().toISOString(),
        stats,
        tasks,
        byClient,
        byPerson,
        byStatus,
        alerts,
        trend: prevMonths,
        team: TEAM,
      }
    });
  } catch(e) {
    res.status(500).json({ ok:false, error:e.message });
  }
});

app.listen(PORT, () => console.log(`Mapê Bridge · porta ${PORT}`));
const portalRoutes = require('./portal-routes');
app.use('/api/portal', portalRoutes);
```

Clica em **"Commit changes"**

**Passo 4 — O Render atualiza sozinho**
Assim que você salvar no GitHub, o Render detecta a mudança e faz o deploy automaticamente. Aguarda 2-3 minutos.

**Passo 5 — Pegue o URL do seu Render**
Acessa render.com → loga → clica no serviço `mape-server`
O URL aparece no topo, algo como `https://mape-server-xxxx.onrender.com`
**Copia esse URL** — vai precisar no próximo passo.

---

## PARTE 2 — Configurar e subir o portal (Netlify)

**Passo 6 — Abra o arquivo portal**
Abre o arquivo `mape-aprovacao-clickup.html` em qualquer editor de texto (Bloco de Notas no Windows, TextEdit no Mac)

**Passo 7 — Substitua o URL do proxy**
Usa Ctrl+F (ou Cmd+F no Mac) pra encontrar:
```
https://SEU-PROXY.onrender.com
```
Substitui pelo URL real que você copiou no Passo 5.
Salva o arquivo.

**Passo 8 — Suba no Netlify**
Acessa netlify.com → loga
Clica em **"Add new site" → "Deploy manually"**
Arrasta o arquivo `mape-aprovacao-clickup.html`

**Passo 9 — Configure o nome do site**
Depois de subir, vai em **"Site configuration" → "Change site name"**
Coloca `aprovacao-mape`
O portal vai ficar em: `https://aprovacao-mape.netlify.app`

---

## PARTE 3 — Configurar o Cloudinary (para uploads de imagem/vídeo)

**Passo 10 — Crie a conta**
Acessa cloudinary.com → cria conta gratuita

**Passo 11 — Crie um Upload Preset**
Dentro do painel do Cloudinary:
Vai em **Settings → Upload → Upload presets**
Clica em **"Add upload preset"**
Muda o modo para **"Unsigned"**
Salva e copia o nome do preset e o **Cloud name** (aparece no topo do painel)

**Passo 12 — Coloque as credenciais no portal**
Abre o arquivo HTML novamente no editor de texto
Encontra e substitui:
```
var CLOUDINARY_CLOUD = 'SEU_CLOUD';
var CLOUDINARY_PRESET = 'SEU_PRESET';
