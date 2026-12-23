import crypto from 'crypto';
import { EmbedBuilder, AttachmentBuilder } from 'discord.js';
import { db, neonPool } from '../databaseEngine.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS ticket_transcripts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    guild_name TEXT,
    channel_name TEXT,
    opener_id TEXT,
    opener_tag TEXT,
    closed_by_tag TEXT,
    messages_json TEXT NOT NULL,
    message_count INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_transcripts_guild ON ticket_transcripts(guild_id);
`);

const PUBLIC_BOT_URL = (process.env.PUBLIC_BOT_URL || 'https://dash.krims-code.net').replace(/\/$/, '');

async function fetchAllChannelMessages(channel, maxMessages = 500) {
  const all = [];
  let beforeId = undefined;

  while (all.length < maxMessages) {
    const batch = await channel.messages.fetch({ limit: 100, ...(beforeId ? { before: beforeId } : {}) }).catch(() => null);
    if (!batch || batch.size === 0) break;
    const arr = [...batch.values()];
    all.push(...arr);
    beforeId = arr[arr.length - 1].id;
    if (batch.size < 100) break;
  }

  return all.reverse();
}

function resolveOpenerId(channel, messages, openerIdHint = null) {
  if (openerIdHint && /^\d{15,22}$/.test(String(openerIdHint))) {
    return String(openerIdHint);
  }
  const topicMatch = (channel?.topic || '').match(/(?:member|user|opener|owner|id)\D*(\d{15,22})/i);
  if (topicMatch) return topicMatch[1];

  for (const m of messages) {
    if (!m.author?.bot && m.author?.id) return m.author.id;
    const mentionMatch = (m.content || '').match(/<@!?(\d{15,22})>/);
    if (mentionMatch) return mentionMatch[1];
  }
  return null;
}

/**
 * Capture ticket messages, upload a 14-day private transcript to www.krims-code.net/transcript/:id,
 * and DM the link to the ticket opener (plus log to staff log channel if present).
 */
function resolveMentions(text, guild, client) {
  if (!text) return '';
  let out = String(text);
  out = out.replace(/<@&(\d{15,22})>/g, (_, rid) => {
    const role = guild?.roles?.cache?.get(rid);
    return role ? `@${role.name}` : '@Role';
  });
  out = out.replace(/<@!?(\d{15,22})>/g, (_, uid) => {
    const mem = guild?.members?.cache?.get(uid);
    const usr = client?.users?.cache?.get(uid);
    const name = mem?.displayName || usr?.globalName || usr?.username;
    return name ? `@${name}` : `@User-${uid.slice(-4)}`;
  });
  out = out.replace(/<#(\d{15,22})>/g, (_, cid) => {
    const ch = guild?.channels?.cache?.get(cid);
    return ch ? `#${ch.name}` : '#channel';
  });
  return out;
}

export async function generateAndSendTranscript({ channel, guild, closedByUser = null, openerIdHint = null }) {
  if (!channel || !guild) return null;

  try {
    const rawMessages = await fetchAllChannelMessages(channel, 500);
    const openerId = resolveOpenerId(channel, rawMessages, openerIdHint);
    const openerMsg = rawMessages.find((m) => m.author?.id === openerId);
    let openerTag = openerMsg?.author?.tag || openerMsg?.author?.username || null;
    if (!openerTag && openerId) {
      const fetched = await channel.client.users.fetch(openerId).catch(() => null);
      openerTag = fetched?.globalName || fetched?.username || `User ${openerId}`;
    }

    const serialized = rawMessages.map((m) => ({
      id: m.id,
      author: m.member?.displayName || m.author?.globalName || m.author?.username || 'Unknown',
      isBot: Boolean(m.author?.bot),
      avatarUrl: m.author?.displayAvatarURL?.({ size: 64, extension: 'png' }) || null,
      content: resolveMentions(m.content || '', guild, channel.client),
      timestamp: m.createdTimestamp || Date.now(),
      embeds: (m.embeds || []).map((e) => ({
        title: resolveMentions(e.title || '', guild, channel.client),
        description: resolveMentions(e.description || '', guild, channel.client),
        color: e.hexColor || (e.color ? `#${Number(e.color).toString(16).padStart(6, '0')}` : '#00f2ff'),
        footer: e.footer?.text || '',
        fields: (e.fields || []).map((f) => ({
          name: resolveMentions(f.name || '', guild, channel.client),
          value: resolveMentions(f.value || '', guild, channel.client),
        })),
      })),
      attachments: [...(m.attachments?.values() || [])].map((a) => ({
        name: a.name || 'file',
        url: a.url,
      })),
    }));

    const id = crypto.randomBytes(16).toString('base64url');
    const now = Date.now();
    const messagesJson = JSON.stringify(serialized);
    db.prepare(`
      INSERT INTO ticket_transcripts (id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, messages_json, message_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      guild.id,
      guild.name,
      channel.name || 'ticket',
      openerId,
      openerTag,
      closedByUser?.tag || closedByUser?.username || null,
      messagesJson,
      serialized.length,
      now
    );
    if (neonPool) {
      neonPool.query(`
        CREATE TABLE IF NOT EXISTS ticket_transcripts (
          id TEXT PRIMARY KEY,
          guild_id TEXT NOT NULL,
          guild_name TEXT,
          channel_name TEXT,
          opener_id TEXT,
          opener_tag TEXT,
          closed_by_tag TEXT,
          messages_json TEXT NOT NULL,
          message_count INTEGER DEFAULT 0,
          created_at BIGINT DEFAULT 0
        )
      `).then(() =>
        neonPool.query(
          `INSERT INTO ticket_transcripts (id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, messages_json, message_count, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO NOTHING`,
          [id, guild.id, guild.name, channel.name || 'ticket', openerId, openerTag, closedByUser?.tag || closedByUser?.username || null, messagesJson, serialized.length, now]
        )
      ).catch(() => {});
    }

    const transcriptUrl = `${PUBLIC_BOT_URL}/transcript/${id}`;
    const archiveUrl = `https://www.krims-code.net/transcripts?guildId=${guild.id}`;

    const txtLines = serialized.map((m) => {
      const ts = new Date(m.timestamp).toISOString();
      const body = [m.content, ...(m.embeds || []).map((e) => `[Embed: ${e.title}] ${e.description}`.trim())].filter(Boolean).join(' ');
      return `[${ts}] ${m.author}: ${body || '(attachment)'}`;
    });
    const txtContent = `Krims Ticket Transcript — #${channel.name || 'ticket'} (${guild.name})\nMessages: ${serialized.length}\nWeb Link: ${transcriptUrl}\n${'='.repeat(60)}\n${txtLines.join('\n') || '(No messages)'}\n`;
    const txtFile = new AttachmentBuilder(Buffer.from(txtContent, 'utf8'), {
      name: `${(channel.name || 'ticket').replace(/[^a-z0-9-_]+/gi, '-')}-transcript.txt`,
    });

    const recipientIds = new Set();
    if (openerId) recipientIds.add(openerId);
    else if (closedByUser?.id) recipientIds.add(closedByUser.id);
    if (guild.ownerId) recipientIds.add(guild.ownerId);

    for (const rid of recipientIds) {
      try {
        const user = await channel.client.users.fetch(rid).catch(() => null);
        if (user && !user.bot) {
          const dmEmbed = new EmbedBuilder()
            .setColor(0x00F2FF)
            .setTitle(`🎫 Ticket Closed — #${channel.name}`)
            .setDescription(
              `Ticket **#${channel.name}** in **${guild.name}** was closed (${serialized.length} messages).\n\n` +
              `🔗 **View Online:** ${transcriptUrl}\n` +
              `📚 **All Server Transcripts:** ${archiveUrl}\n` +
              `📎 *Full \`.txt\` transcript is also attached below.*`
            )
            .setFooter({ text: `${guild.name} • Krims Code AI Transcripts` })
            .setTimestamp();
          await user.send({ embeds: [dmEmbed], files: [txtFile] }).catch(() => {});
        }
      } catch {}
    }

    // Log to staff channel if available
    try {
      const logCh = guild.channels.cache.find((c) => {
        if (!c.isTextBased?.() || c.id === channel.id) return false;
        const n = (c.name || '').toLowerCase();
        return n.includes('support-log') || n.includes('ticket-log') || n.includes('warden-deck') || n.includes('mod-log');
      });
      if (logCh) {
        const logEmbed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`🎫 Ticket Closed — #${channel.name}`)
          .setDescription(
            `**Opened By:** ${openerId ? `<@${openerId}>` : (openerTag || 'Unknown')}\n` +
            `**Closed By:** ${closedByUser ? `<@${closedByUser.id}>` : 'Staff'}\n` +
            `**Messages:** ${serialized.length}\n` +
            `**Transcript:** [Open Online](${transcriptUrl}) • [All Transcripts](${archiveUrl})`
          )
          .setTimestamp();
        await logCh.send({ embeds: [logEmbed], files: [txtFile] }).catch(() => {});
      }
    } catch {}

    return transcriptUrl;
  } catch (err) {
    console.warn('[TicketTranscript] Error generating transcript:', err.message);
    return null;
  }
}

export async function listTicketTranscripts(guildId, limit = 50) {
  const gId = String(guildId || '').trim();
  if (!gId) return [];
  let rows = db.prepare(
    'SELECT id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, message_count, created_at FROM ticket_transcripts WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?'
  ).all(gId, limit);
  if (rows.length === 0 && neonPool) {
    try {
      const q = await neonPool.query(
        'SELECT id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, message_count, created_at FROM ticket_transcripts WHERE guild_id = $1 ORDER BY created_at DESC LIMIT $2',
        [gId, limit]
      );
      rows = q.rows || [];
    } catch {}
  }
  return rows.map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    guildName: r.guild_name,
    channelName: r.channel_name,
    openerId: r.opener_id,
    openerTag: r.opener_tag,
    closedByTag: r.closed_by_tag,
    messageCount: Number(r.message_count || 0),
    createdAt: Number(r.created_at || 0),
    url: `${PUBLIC_BOT_URL}/transcript/${r.id}`,
  }));
}

export async function getTicketTranscriptById(id) {
  const tid = String(id || '').trim();
  if (!tid) return null;
  let row = db.prepare('SELECT * FROM ticket_transcripts WHERE id = ?').get(tid);
  if (!row && neonPool) {
    try {
      const q = await neonPool.query('SELECT * FROM ticket_transcripts WHERE id = $1', [tid]);
      row = q.rows?.[0] || null;
    } catch {}
  }
  if (!row) return null;
  let messages = [];
  try { messages = JSON.parse(row.messages_json || '[]'); } catch {}
  return {
    id: row.id,
    guildId: row.guild_id,
    guildName: row.guild_name,
    channelName: row.channel_name,
    openerId: row.opener_id,
    openerTag: row.opener_tag,
    closedByTag: row.closed_by_tag,
    messageCount: Number(row.message_count || messages.length),
    createdAt: Number(row.created_at || 0),
    messages,
  };
}

function escHtml(s) {
  return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function formatDiscordMarkdown(raw) {
  if (!raw) return '';
  let s = escHtml(raw);
  // Highlight any remaining raw <@id>, <@&id>, <#id> or resolved @Name / #chan mentions
  s = s.replace(/&lt;@&amp;(\d+)&gt;/g, '<span class="mention">@Role</span>');
  s = s.replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="mention">@User-${id.slice(-4)}</span>`);
  s = s.replace(/&lt;#(\d+)&gt;/g, '<span class="mention">#channel</span>');
  s = s.replace(/(^|[\s(])(@[A-Za-z0-9_.\-\u00C0-\u024F\u{1F300}-\u{1FAFF} ]{1,32}?)(?=[.,!?:;)\s]|$)/gu, '$1<span class="mention">$2</span>');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  s = s.replace(/^&gt;&gt;&gt;\s*(.+)$/gm, '<blockquote class="quote">$1</blockquote>');
  s = s.replace(/^&gt;\s*(.+)$/gm, '<blockquote class="quote">$1</blockquote>');
  s = s.replace(/\n/g, '<br>');
  return s;
}

export function renderTranscriptHtml(t) {
  const createdStr = t.createdAt ? new Date(t.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'Just now';
  const rowsHtml = (t.messages || []).map((m) => {
    const dt = new Date(m.timestamp || Date.now()).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' });
    const initial = escHtml((m.author || 'U').slice(0, 1).toUpperCase());
    const avHtml = m.avatarUrl
      ? `<img class="av" src="${escHtml(m.avatarUrl)}" alt="${escHtml(m.author)}" loading="lazy" />`
      : `<div class="av av-fallback">${initial}</div>`;
    const tagHtml = m.isBot ? `<span class="tag app">APP</span>` : '';
    const contentHtml = m.content ? `<div class="content">${formatDiscordMarkdown(m.content)}</div>` : '';
    const embedsHtml = (m.embeds || []).map((e) => {
      const col = /^#[0-9a-fA-F]{6}$/.test(e.color || '') ? e.color : '#00f2ff';
      const fieldsHtml = (e.fields || []).length
        ? `<div class="embed-fields">${e.fields.map((f) => `<div class="embed-field"><div class="embed-fn">${formatDiscordMarkdown(f.name)}</div><div class="embed-fv">${formatDiscordMarkdown(f.value)}</div></div>`).join('')}</div>`
        : '';
      return `<div class="embed" style="border-left-color:${col}">
        ${e.title ? `<div class="embed-title">${formatDiscordMarkdown(e.title)}</div>` : ''}
        ${e.description ? `<div class="embed-desc">${formatDiscordMarkdown(e.description)}</div>` : ''}
        ${fieldsHtml}
        ${e.footer ? `<div class="embed-foot">${escHtml(e.footer)}</div>` : ''}
      </div>`;
    }).join('');
    const attachHtml = (m.attachments || []).map((a) =>
      /\.(png|jpe?g|gif|webp)$/i.test(a.name || '')
        ? `<div class="att"><a href="${escHtml(a.url)}" target="_blank" rel="noreferrer"><img src="${escHtml(a.url)}" alt="${escHtml(a.name)}" /></a></div>`
        : `<div class="att-file"><a href="${escHtml(a.url)}" target="_blank" rel="noreferrer">📎 ${escHtml(a.name)}</a></div>`
    ).join('');
    return `<article class="msg ${m.isBot ? 'bot' : ''}">
      ${avHtml}
      <div class="body">
        <div class="head">
          <span class="name">${escHtml(m.author)}</span>${tagHtml}
          <time class="ts">${escHtml(dt)}</time>
        </div>
        ${contentHtml}${embedsHtml}${attachHtml}
      </div>
    </article>`;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>#${escHtml(t.channelName)} — ${escHtml(t.guildName)} • Krims Transcript</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet" />
  <style>
    :root{--bg:#0b0d12;--soft:#12161f;--surface:#181d28;--line:#232a38;--text:#eef2f6;--dim:#94a3b8;--muted:#64748b;--accent:#00f2ff;--accent2:#10b981;}
    *{box-sizing:border-box}
    body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 Inter,system-ui,sans-serif;}
    a{color:var(--accent);text-decoration:none}
    a:hover{text-decoration:underline}
    header,main,footer{max-width:880px;margin:0 auto;padding:0 18px}
    header{padding-top:30px;padding-bottom:18px;border-bottom:1px solid var(--line)}
    .top-row{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}
    .brand{font-family:'JetBrains Mono',monospace;font-weight:700;letter-spacing:.16em;font-size:11px;color:var(--accent);text-transform:uppercase}
    h1{margin:6px 0 4px;font-size:24px;line-height:1.2}
    .guild{color:var(--dim);font-size:14px}
    .archive-btn{background:var(--accent);color:#041019;padding:9px 15px;border-radius:10px;font-weight:700;font-size:13px;white-space:nowrap}
    .archive-btn:hover{text-decoration:none;opacity:.92}
    .info{display:flex;flex-wrap:wrap;gap:12px 26px;margin-top:16px;padding:12px 14px;background:var(--soft);border:1px solid var(--line);border-radius:10px;font-size:14px}
    .info span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.09em;color:var(--muted);margin-bottom:2px}
    main{padding-top:8px;padding-bottom:32px}
    .msg{display:flex;gap:13px;padding:14px 4px;border-bottom:1px solid rgba(255,255,255,0.05)}
    .av{width:40px;height:40px;border-radius:50%;flex:none;background:var(--surface);object-fit:cover}
    .av-fallback{display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--accent);border:1px solid var(--line)}
    .body{min-width:0;flex:1}
    .head{display:flex;flex-wrap:wrap;align-items:center;gap:7px}
    .name{font-weight:600;color:#fff}
    .bot .name{color:var(--accent)}
    .tag{font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;letter-spacing:.04em}
    .tag.app{background:#5865f2;color:#fff}
    .ts{font-size:12px;color:var(--muted)}
    .content{margin-top:4px;color:#dbe2ea;word-break:break-word}
    .content code{font-family:'JetBrains Mono',monospace;font-size:13px;background:#1e2432;padding:1px 5px;border-radius:4px;color:#e2e8f0}
    .mention{background:rgba(88,101,242,0.22);color:#c7d2fe;padding:1px 5px;border-radius:4px;font-weight:500}
    .quote{margin:6px 0;padding:4px 10px;border-left:3px solid #475569;color:#cbd5e1;background:rgba(255,255,255,0.03);border-radius:0 6px 6px 0}
    .embed{margin-top:8px;border-left:4px solid var(--accent);background:var(--soft);border-radius:8px;padding:12px 14px;border-top:1px solid rgba(255,255,255,0.04);border-right:1px solid rgba(255,255,255,0.04);border-bottom:1px solid rgba(255,255,255,0.04)}
    .embed-title{font-weight:700;font-size:15px;color:#fff;margin-bottom:6px}
    .embed-desc{font-size:14px;color:#cbd5e1;line-height:1.55}
    .embed-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:10px}
    .embed-fn{font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:2px}
    .embed-fv{font-size:13.5px;color:#e2e8f0}
    .embed-foot{margin-top:8px;font-size:11.5px;color:var(--muted)}
    .att img{max-width:360px;max-height:260px;border-radius:8px;margin-top:8px;border:1px solid var(--line)}
    .att-file{margin-top:6px;font-size:13px}
    footer{padding:18px;text-align:center;color:var(--muted);font-size:12px;border-top:1px solid var(--line)}
  </style>
</head>
<body>
  <header>
    <div class="top-row">
      <div>
        <div class="brand">KRIMS CODE • TRANSCRIPT ARCHIVE</div>
        <h1>#${escHtml(t.channelName)}</h1>
        <div class="guild">${escHtml(t.guildName)}</div>
      </div>
      <a class="archive-btn" href="https://www.krims-code.net/transcripts?guildId=${escHtml(t.guildId)}">📚 All Server Transcripts</a>
    </div>
    <div class="info">
      <div><span>Opened By</span><strong>${escHtml(t.openerTag || t.openerId || 'Unknown')}</strong></div>
      <div><span>Closed By</span><strong>${escHtml(t.closedByTag || 'Staff')}</strong></div>
      <div><span>Messages</span><strong>${t.messageCount}</strong></div>
      <div><span>Saved</span><strong>${escHtml(createdStr)}</strong></div>
    </div>
  </header>
  <main>
    ${rowsHtml || '<div style="padding:28px 0;color:var(--muted);">No messages recorded in this ticket.</div>'}
  </main>
  <footer>Powered by Krims Code AI™ • dash.krims-code.net</footer>
</body>
</html>`;
}
