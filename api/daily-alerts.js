
'use strict';

const { timingSafeEqual } = require('node:crypto');

const APP_URL = 'https://taskflow-cloud-ten.vercel.app';
const TZ = 'America/Sao_Paulo';

function localDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);

  const get = type => parts.find(p => p.type === type).value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return false;
  }

  const d = new Date(`${s}T00:00:00Z`);

  return Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === s;
}

const iso = d => d.toISOString().slice(0, 10);

const weekdays = {
  'Segundas-feiras': 1,
  'Terças-feiras': 2,
  'Quartas-feiras': 3,
  'Quintas-feiras': 4,
  'Sextas-feiras': 5,
  'Aos sábados': 6,
  'Aos domingos': 0
};

function nextDate(rule, date) {
  if (!validDate(date)) return null;

  const d = new Date(`${date}T00:00:00Z`);

  if (rule === 'Diariamente') {
    d.setUTCDate(d.getUTCDate() + 1);
  } else if (rule === 'Semanalmente') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (rule === 'Mensalmente') {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);

    const last = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)
    ).getUTCDate();

    d.setUTCDate(Math.min(day, last));
  } else if (Object.hasOwn(weekdays, rule)) {
    const delta = (weekdays[rule] - d.getUTCDay() + 7) % 7;
    d.setUTCDate(d.getUTCDate() + (delta || 7));
  } else {
    return null;
  }

  return iso(d);
}

function projectedTasks(raw, today) {
  const tasks = Array.isArray(raw)
    ? raw.filter(t => t && typeof t.title === 'string')
    : [];

  const output = tasks.slice();
  const series = new Map();
  const seen = new Set();

  for (const task of tasks) {
    const key = task.seriesId || task.id;

    if (!key || !validDate(task.dueDate)) continue;

    seen.add(JSON.stringify([key, task.dueDate]));

    if (!nextDate(task.recurrence, task.dueDate)) continue;

    const previous = series.get(key);

    if (!previous || previous.dueDate < task.dueDate) {
      series.set(key, task);
    }
  }

  for (const [key, latest] of series) {
    let date = nextDate(latest.recurrence, latest.dueDate);

    for (
      let i = 0;
      date && date <= today && i < 366;
      i++, date = nextDate(latest.recurrence, date)
    ) {
      const occurrence = JSON.stringify([key, date]);

      if (seen.has(occurrence)) continue;

      seen.add(occurrence);

      output.push({
        ...latest,
        dueDate: date,
        status: 'todo',
        projected: true
      });
    }
  }

  return output;
}

function categorize(raw, today) {
  const groups = {
    today: [],
    overdue: [],
    progress: [],
    noDate: []
  };

  for (const t of projectedTasks(raw, today)) {
    if (t.status === 'done') continue;

    const date = validDate(t.dueDate) ? t.dueDate : null;

    if (date === today) {
      groups.today.push(t);
    } else if (date && date < today) {
      groups.overdue.push(t);
    } else if (t.status === 'progress') {
      groups.progress.push(t);
    } else if (!date) {
      groups.noDate.push(t);
    }
  }

  const rank = { high: 0, medium: 1, low: 2 };

  for (const list of Object.values(groups)) {
    list.sort((a, b) =>
      (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1) ||
      String(a.dueDate || '').localeCompare(String(b.dueDate || ''))
    );
  }

  return groups;
}

const escape = v =>
  String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

const format = date =>
  validDate(date) ? date.split('-').reverse().join('/') : 'Sem prazo';

function makeEmail(raw, today) {
  const g = categorize(raw, today);

  const sections = [
    ['today', 'Para hoje'],
    ['overdue', 'Atrasadas'],
    ['progress', 'Em andamento (outras)'],
    ['noDate', 'Pendentes sem prazo']
  ];

  const total = Object.values(g).reduce(
    (a, b) => a + b.length, 0
  );

  const meta = t => [
    format(t.dueDate),
    ({ high: 'Alta', medium: 'Média', low: 'Baixa' })[t.priority] || 'Média',
    t.status === 'progress' ? 'Em andamento' : 'A fazer',
    t.recurrence || null
  ].filter(Boolean).join(' · ');

  const htmlSections = sections.map(([key, label]) => `
    <h2 style="font-size:17px;margin:24px 0 9px;color:#172235">
      ${label} (${g[key].length})
    </h2>
    ${
      g[key].length
        ? g[key].slice(0, 25).map(t => `
          <div style="background:#f2f5fa;border-radius:10px;padding:12px 15px;margin:7px 0">
            <strong style="font-size:15px;color:#172235">
              ${escape(t.title.slice(0, 180))}
            </strong>
            <div style="font-size:12px;color:#52627a;margin-top:4px">
              ${escape(meta(t))}
            </div>
          </div>
        `).join('')
        : '<p style="color:#64748b;font-size:14px">Nenhuma atividade.</p>'
    }
    ${
      g[key].length > 25
        ? `<p>Mais ${g[key].length - 25} atividades no painel.</p>`
        : ''
    }
  `).join('');

  const html = `
    <!doctype html>
    <html lang="pt-BR">
    <body style="margin:0;background:#edf2f7;font-family:Arial,sans-serif;color:#172235">
      <div style="max-width:640px;margin:0 auto;padding:24px 12px">
        <div style="background:#fff;border-radius:18px;overflow:hidden">
          <div style="background:#254fca;background-image:linear-gradient(120deg,#398be9,#4a42c8);color:#fff;padding:26px">
            <div style="font-size:13px;font-weight:bold;letter-spacing:1px">
              ARKON TAREFAS
            </div>
            <h1 style="font-size:26px;margin:12px 0 6px">
              Seu resumo diário
            </h1>
            <div>${format(today)} · ${total} atividades para acompanhar</div>
          </div>
          <div style="padding:22px">
            ${htmlSections}
            <p style="margin:30px 0">
              <a href="${APP_URL}" style="display:inline-block;background:#172235;color:#fff;text-decoration:none;border-radius:10px;padding:14px 22px;font-weight:bold">
                Abrir Arkon Tarefas
              </a>
            </p>
            <p style="font-size:12px;color:#64748b;line-height:1.5">
              Resumo baseado nas últimas tarefas salvas na nuvem.
              Para interromper os envios, entre no sistema e desative
              Alertas por e-mail no menu lateral.
            </p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
ARKON TAREFAS — Resumo diário ${format(today)}
${total} atividades para acompanhar

${sections.map(([key, label]) =>
  `${label} (${g[key].length})
${g[key].slice(0, 25).map(t =>
  `- ${t.title.slice(0, 180)} (${meta(t)})`
).join('\n') || 'Nenhuma atividade.'}
${g[key].length > 25 ? `Mais ${g[key].length - 25} atividades no painel.` : ''}`
).join('\n\n')}

Acesse ${APP_URL}
Para desativar, use Alertas por e-mail no painel.
  `;

  return {
    subject: `Arkon Tarefas | Resumo diário - ${format(today)}`,
    html,
    text
  };
}

function authorized(header, secret) {
  if (!secret || typeof header !== 'string') return false;

  const a = Buffer.from(header);
  const b = Buffer.from('Bearer ' + secret);

  return a.length === b.length && timingSafeEqual(a, b);
}

async function deliver(db, pref, today, env, request = fetch) {
  const id = pref.user_id;

  const { data: account, error: authError } =
    await db.auth.admin.getUserById(id);

  if (authError) throw new Error('auth lookup');

  const user = account?.user;

  if (!user?.email || !user.email_confirmed_at) {
    return 'skipped';
  }

  const { data: row, error: readError } = await db
    .from('taskflow_data')
    .select('tasks')
    .eq('user_id', id)
    .maybeSingle();

  if (readError) throw new Error('tasks lookup');

  const { data: setting, error: prefError } = await db
    .from('arkon_email_preferences')
    .select('enabled')
    .eq('user_id', id)
    .maybeSingle();

  if (prefError) throw new Error('preference lookup');

  if (setting?.enabled !== true) return 'skipped';

  const claim = await db
    .from('arkon_email_log')
    .insert({
      user_id: id,
      digest_date: today,
      status: 'processing'
    });

  if (claim.error?.code === '23505') return 'duplicate';
  if (claim.error) throw new Error('claim failed');

  let status = 'failed';
  let providerId = null;

  try {
    const result = await request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `arkon-daily/${id}/${today}`
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [user.email],
        ...makeEmail(row?.tasks, today)
      }),
      signal: AbortSignal.timeout(12000)
    });

    if (result.ok) {
      status = 'accepted';
      const payload = await result.json().catch(() => ({}));
      providerId = payload.id || null;
    } else {
      console.error('Arkon e-mail: provider status', result.status);
    }
  } catch {
    console.error('Arkon e-mail: request failed or timed out');
  }

  const log = await db
    .from('arkon_email_log')
    .update({
      status,
      provider_id: providerId
    })
    .eq('user_id', id)
    .eq('digest_date', today);

  if (log.error) throw new Error('log update failed');

  return status;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const env = process.env;

  if (!authorized(req.headers.authorization, env.CRON_SECRET)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (
    !env.SUPABASE_URL ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.RESEND_API_KEY ||
    !env.EMAIL_FROM
  ) {
    return res.status(503).json({
      error: 'Missing server configuration'
    });
  }

  const { createClient } = require('@supabase/supabase-js');

  const db = createClient(
    env.SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    }
  );

  const today = localDay();

  const counts = {
    accepted: 0,
    failed: 0,
    duplicate: 0,
    skipped: 0
  };

  try {
    let cursor = null;

    for (;;) {
      let query = db
        .from('arkon_email_preferences')
        .select('user_id')
        .eq('enabled', true)
        .order('user_id')
        .limit(100);

      if (cursor) {
        query = query.gt('user_id', cursor);
      }

      const { data, error } = await query;

      if (error) throw new Error('preferences lookup');
      if (!data?.length) break;

      for (const pref of data) {
        try {
          const status = await deliver(db, pref, today, env);
          counts[status]++;
        } catch {
          counts.failed++;
          console.error('Arkon e-mail: user processing failed');
        }

        await new Promise(resolve => setTimeout(resolve, 550));
      }

      cursor = data[data.length - 1].user_id;

      if (data.length < 100) break;
    }

    return res.status(counts.failed ? 502 : 200).json({
      date: today,
      ...counts
    });

  } catch {
    console.error('Arkon e-mail: daily job failed');

    return res.status(500).json({
      error: 'Daily job failed',
      ...counts
    });
  }
}

module.exports = handler;

module.exports._test = {
  localDay,
  nextDate,
  projectedTasks,
  categorize,
  makeEmail,
  authorized,
  deliver
};
