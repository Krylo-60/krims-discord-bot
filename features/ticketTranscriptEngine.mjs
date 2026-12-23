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
  const channel = escHtml(t.channelName || "ticket");
  const guild = escHtml(t.guildName || "Discord Server");
  const opener = escHtml(t.openerTag || (t.openerId ? "User " + t.openerId : "Unknown"));
  const closedBy = escHtml(t.closedByTag || "Staff");
  const txId = escHtml(t.id || "");
  const guildId = escHtml(t.guildId || "");
  const messages = Array.isArray(t.messages) ? t.messages : [];
  const openedDate = t.openedAt ? new Date(t.openedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "N/A";
  const closedDate = t.closedAt ? new Date(t.closedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "N/A";

  const participantsMap = new Map();
  for (const m of messages) {
    const key = m.author || "Unknown";
    if (!participantsMap.has(key)) {
      participantsMap.set(key, { name: key, bot: Boolean(m.authorBot), avatarUrl: m.avatarUrl || "", count: 0 });
    }
    participantsMap.get(key).count += 1;
  }
  const participantsHtml = [...participantsMap.values()].map(p => `
    <span class="tx-part ${p.bot ? "tx-part-bot" : ""}">
      ${p.avatarUrl ? `<img class="tx-part-av" src="${escHtml(p.avatarUrl)}" alt="" loading="lazy"/>` : `<span class="tx-part-av tx-part-fb">${escHtml(p.name.slice(0, 1).toUpperCase())}</span>`}
      <span>${escHtml(p.name)}</span>
      <span class="tx-part-cnt">${p.count}</span>
    </span>
  `).join("");

  const msgsHtml = messages.map((m, i) => {
    const author = escHtml(m.author || "Unknown");
    const initial = escHtml((m.author || "?").slice(0, 1).toUpperCase());
    const avatar = m.avatarUrl
      ? `<img class="tx-avatar" src="${escHtml(m.avatarUrl)}" alt="${author}" loading="lazy"/>`
      : `<div class="tx-avatar tx-avatar-fallback">${initial}</div>`;
    const badge = m.authorBot
      ? `<span class="tx-badge-app">APP</span>`
      : `<span class="tx-badge-member">MEMBER</span>`;
    const ts = m.timestamp ? new Date(m.timestamp).toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" }) : "";
    const bodyHtml = m.content ? `<div class="tx-content">${formatDiscordMarkdown(m.content)}</div>` : "";

    const embedsHtml = (Array.isArray(m.embeds) ? m.embeds : []).map(e => {
      const color = escHtml(e.color || "#00f2ff");
      const eTitle = e.title ? `<div class="tx-embed-title">${formatDiscordMarkdown(e.title)}</div>` : "";
      const eDesc = e.description ? `<div class="tx-embed-desc">${formatDiscordMarkdown(e.description)}</div>` : "";
      const eFields = (Array.isArray(e.fields) ? e.fields : []).map(f => `
        <div class="tx-embed-field ${f.inline ? "inline" : ""}">
          <div class="tx-embed-fn">${formatDiscordMarkdown(f.name || "")}</div>
          <div class="tx-embed-fv">${formatDiscordMarkdown(f.value || "")}</div>
        </div>
      `).join("");
      const eFooter = e.footer ? `<div class="tx-embed-footer">${escHtml(e.footer)}</div>` : "";
      return `<div class="tx-embed" style="border-left-color:${color}">${eTitle}${eDesc}${eFields ? `<div class="tx-embed-fields">${eFields}</div>` : ""}${eFooter}</div>`;
    }).join("");

    const attsHtml = (Array.isArray(m.attachments) ? m.attachments : []).map(a => {
      const url = escHtml(a.url || "");
      const name = escHtml(a.name || "attachment");
      const isImg = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url || "") || /\.(png|jpe?g|gif|webp)$/i.test(a.name || "");
      if (isImg && url) {
        return `<div class="tx-att-img-wrap"><a href="${url}" target="_blank" rel="noopener"><img class="tx-att-img" src="${url}" alt="${name}" loading="lazy"/></a></div>`;
      }
      return `<div class="tx-att-file"><a href="${url}" target="_blank" rel="noopener">📎 ${name}</a></div>`;
    }).join("");

    const searchData = escHtml(`${m.author || ""} ${m.content || ""} ${(m.embeds || []).map(e => (e.title || "") + " " + (e.description || "")).join(" ")}`.toLowerCase());

    return `
      <div class="tx-msg" data-idx="${i}" data-search="${searchData}">
        <div class="tx-av-col">${avatar}</div>
        <div class="tx-body-col">
          <div class="tx-meta">
            <span class="tx-author">${author}</span>
            ${badge}
            <span class="tx-time">${escHtml(ts)}</span>
          </div>
          ${bodyHtml}
          ${embedsHtml}
          ${attsHtml}
        </div>
      </div>
    `;
  }).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Krims Transcript • #${channel}</title>
  <link rel="icon" type="image/png" href="https://www.krims-code.net/logo.png"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
  <style>
    @font-face {
      font-family: "KrimsDisplay";
      src: url("https://www.krims-code.net/fonts/KrimsDisplay-Bold.ttf") format("truetype");
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    :root {
      --bg: #07090e;
      --bg-card: #0e131d;
      --bg-embed: #121826;
      --border: rgba(0, 242, 255, 0.16);
      --border-soft: rgba(255, 255, 255, 0.08);
      --cyan: #00f2ff;
      --purple: #7c3aed;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --dim: #64748b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Inter", system-ui, -apple-system, sans-serif;
      background:
        radial-gradient(circle at 12% 0%, rgba(0, 242, 255, 0.12), transparent 38%),
        radial-gradient(circle at 88% 12%, rgba(124, 58, 237, 0.12), transparent 40%),
        var(--bg);
      color: var(--text);
      min-height: 100vh;
    }
    .tx-wrap { max-width: 1000px; margin: 0 auto; padding: 28px 18px 64px; }
    .tx-hero {
      position: relative;
      background: linear-gradient(145deg, rgba(14, 19, 29, 0.96), rgba(9, 13, 21, 0.96));
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 22px 24px;
      margin-bottom: 18px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.05);
      overflow: hidden;
    }
    .tx-hero::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, var(--cyan), var(--purple), transparent);
    }
    .tx-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
    .tx-brand-row { display: flex; align-items: center; gap: 14px; }
    .tx-logo {
      width: 54px;
      height: 54px;
      border-radius: 14px;
      border: 1px solid rgba(0, 242, 255, 0.35);
      background: rgba(0, 242, 255, 0.06);
      box-shadow: 0 0 24px rgba(0, 242, 255, 0.22);
      object-fit: cover;
      flex-shrink: 0;
    }
    .tx-brand {
      font-family: "KrimsDisplay", "Inter", sans-serif;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: var(--cyan);
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .tx-title { margin: 0; font-size: 23px; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .tx-id-pill {
      font-family: "JetBrains Mono", monospace;
      font-size: 11px;
      color: var(--muted);
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--border-soft);
      padding: 3px 8px;
      border-radius: 999px;
    }
    .tx-sub { font-size: 13px; color: var(--muted); margin-top: 4px; }
    .tx-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .tx-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 14px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border-soft);
      color: var(--text);
      text-decoration: none;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.18s ease;
    }
    .tx-btn:hover { background: rgba(0, 242, 255, 0.1); border-color: rgba(0, 242, 255, 0.4); color: #fff; transform: translateY(-1px); }
    .tx-btn-primary {
      background: rgba(0, 242, 255, 0.12);
      border-color: rgba(0, 242, 255, 0.35);
      color: var(--cyan);
    }
    .tx-stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 10px;
      margin-top: 18px;
      padding-top: 16px;
      border-top: 1px solid var(--border-soft);
    }
    .tx-stat {
      background: rgba(255, 255, 255, 0.025);
      border: 1px solid rgba(255, 255, 255, 0.05);
      border-radius: 10px;
      padding: 10px 12px;
    }
    .tx-stat-k { font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; }
    .tx-stat-v { font-size: 13px; color: #f8fafc; font-weight: 600; margin-top: 3px; word-break: break-word; }

    .tx-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--bg-card);
      border: 1px solid var(--border-soft);
      border-radius: 14px;
      padding: 12px 16px;
      margin-bottom: 16px;
    }
    .tx-search-wrap { position: relative; flex: 1 1 260px; }
    .tx-search {
      width: 100%;
      background: rgba(7, 9, 14, 0.75);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 9px 12px 9px 34px;
      color: #fff;
      font-size: 13px;
      outline: none;
      transition: border-color 0.18s;
    }
    .tx-search:focus { border-color: var(--cyan); }
    .tx-search-ico { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); font-size: 13px; opacity: 0.65; }
    .tx-parts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .tx-part {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border-soft);
      border-radius: 999px;
      padding: 4px 10px 4px 5px;
      font-size: 12px;
      color: var(--text);
    }
    .tx-part-bot { border-color: rgba(88, 101, 242, 0.45); background: rgba(88, 101, 242, 0.12); }
    .tx-part-av { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; }
    .tx-part-fb { display: inline-flex; align-items: center; justify-content: center; background: #1e293b; color: var(--cyan); font-weight: 700; font-size: 10px; }
    .tx-part-cnt { font-family: "JetBrains Mono", monospace; font-size: 10.5px; color: var(--muted); }

    .tx-feed {
      background: var(--bg-card);
      border: 1px solid var(--border-soft);
      border-radius: 16px;
      overflow: hidden;
    }
    .tx-msg {
      display: flex;
      gap: 14px;
      padding: 15px 20px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.045);
      transition: background 0.14s ease;
    }
    .tx-msg:last-child { border-bottom: none; }
    .tx-msg:hover { background: rgba(0, 242, 255, 0.03); }
    .tx-msg.hidden { display: none; }
    .tx-avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; border: 1px solid rgba(255, 255, 255, 0.08); }
    .tx-avatar-fallback {
      display: flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, #00f2ff33, #7c3aed44);
      color: #fff; font-weight: 700; font-size: 15px;
    }
    .tx-body-col { flex: 1; min-width: 0; }
    .tx-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 5px; }
    .tx-author { font-weight: 600; color: #f8fafc; font-size: 14.5px; }
    .tx-badge-app {
      background: #5865f2; color: #fff; font-size: 10px; font-weight: 700;
      padding: 2px 6px; border-radius: 4px; letter-spacing: 0.04em;
    }
    .tx-badge-member {
      background: rgba(0, 242, 255, 0.12); color: var(--cyan); font-size: 10px; font-weight: 700;
      padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(0, 242, 255, 0.25);
    }
    .tx-time { font-size: 12px; color: var(--dim); }
    .tx-content { font-size: 14px; line-height: 1.58; color: var(--text); word-break: break-word; }
    .tx-content code, .tx-embed code {
      background: rgba(255, 255, 255, 0.08); padding: 2px 6px; border-radius: 5px;
      font-family: "JetBrains Mono", monospace; font-size: 12.5px; color: #7dd3fc;
    }
    .tx-pre {
      background: #06080d; border: 1px solid var(--border-soft); border-radius: 8px;
      padding: 10px 12px; overflow-x: auto; font-family: "JetBrains Mono", monospace; font-size: 12.5px; margin: 6px 0;
    }
    .tx-mention {
      background: rgba(88, 101, 242, 0.22); color: #c7d2fe; padding: 1px 6px;
      border-radius: 4px; font-weight: 500; font-size: 13px;
    }
    .tx-quote { border-left: 3px solid #475569; padding-left: 10px; color: #cbd5e1; margin: 4px 0; }
    .tx-link { color: var(--cyan); text-decoration: none; }
    .tx-link:hover { text-decoration: underline; }
    .tx-embed {
      margin-top: 8px; background: var(--bg-embed); border-left: 4px solid var(--cyan);
      border-radius: 8px; padding: 12px 14px; max-width: 600px;
      border-top: 1px solid rgba(255,255,255,0.04); border-right: 1px solid rgba(255,255,255,0.04); border-bottom: 1px solid rgba(255,255,255,0.04);
    }
    .tx-embed-title { font-weight: 700; color: #fff; font-size: 14.5px; margin-bottom: 6px; }
    .tx-embed-desc { font-size: 13.5px; line-height: 1.52; color: #cbd5e1; }
    .tx-embed-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-top: 10px; }
    .tx-embed-fn { font-size: 12px; font-weight: 700; color: #94a3b8; margin-bottom: 2px; }
    .tx-embed-fv { font-size: 13px; color: #e2e8f0; }
    .tx-embed-footer { margin-top: 10px; font-size: 11.5px; color: var(--dim); }
    .tx-att-img-wrap { margin-top: 8px; }
    .tx-att-img { max-width: 420px; max-height: 320px; border-radius: 10px; border: 1px solid var(--border-soft); }
    .tx-att-file { margin-top: 6px; font-size: 13px; }
    .tx-att-file a { color: var(--cyan); text-decoration: none; }
    .tx-empty { padding: 36px; text-align: center; color: var(--muted); font-size: 14px; }
    .tx-foot { text-align: center; margin-top: 22px; font-size: 12px; color: var(--dim); }
    @media (max-width: 640px) {
      .tx-hero { padding: 18px 16px; }
      .tx-msg { padding: 14px; }
      .tx-att-img { max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="tx-wrap">
    <div class="tx-hero">
      <div class="tx-top">
        <div class="tx-brand-row">
          <img class="tx-logo" src="https://www.krims-code.net/logo.png" alt="Krims Code"/>
          <div>
            <div class="tx-brand">Krims Ticket Transcript</div>
            <h1 class="tx-title">
              <span>#${channel}</span>
              <span class="tx-id-pill">ID: ${txId}</span>
            </h1>
            <div class="tx-sub">${guild}</div>
          </div>
        </div>
        <div class="tx-actions">
          <button class="tx-btn" id="tx-copy" type="button">🔗 Copy Link</button>
          <button class="tx-btn" id="tx-dl" type="button">⬇️ Download .txt</button>
          <a class="tx-btn tx-btn-primary" href="https://www.krims-code.net/transcripts?guildId=${guildId}">📚 All Transcripts</a>
        </div>
      </div>
      <div class="tx-stats">
        <div class="tx-stat"><div class="tx-stat-k">Opened By</div><div class="tx-stat-v">${opener}</div></div>
        <div class="tx-stat"><div class="tx-stat-k">Closed By</div><div class="tx-stat-v">${closedBy}</div></div>
        <div class="tx-stat"><div class="tx-stat-k">Opened</div><div class="tx-stat-v">${escHtml(openedDate)}</div></div>
        <div class="tx-stat"><div class="tx-stat-k">Closed</div><div class="tx-stat-v">${escHtml(closedDate)}</div></div>
        <div class="tx-stat"><div class="tx-stat-k">Messages</div><div class="tx-stat-v" id="tx-count">${messages.length}</div></div>
      </div>
    </div>

    <div class="tx-toolbar">
      <div class="tx-search-wrap">
        <span class="tx-search-ico">🔍</span>
        <input id="tx-search" class="tx-search" type="search" placeholder="Search messages, users, or embeds..."/>
      </div>
      <div class="tx-parts">${participantsHtml}</div>
    </div>

    <div class="tx-feed" id="tx-feed">
      ${msgsHtml || '<div class="tx-empty">No messages recorded in this ticket.</div>'}
    </div>

    <div class="tx-foot">
      Powered by <strong style="color:#00f2ff">Krims Code AI™</strong> • Secured Ticket Archive
    </div>
  </div>
  <script>
    (function(){
      var search = document.getElementById("tx-search");
      var rows = Array.prototype.slice.call(document.querySelectorAll(".tx-msg"));
      var countEl = document.getElementById("tx-count");
      var total = rows.length;
      if (search) {
        search.addEventListener("input", function(){
          var q = search.value.trim().toLowerCase();
          var visible = 0;
          rows.forEach(function(r){
            var ok = !q || (r.getAttribute("data-search") || "").indexOf(q) !== -1;
            r.classList.toggle("hidden", !ok);
            if (ok) visible++;
          });
          if (countEl) countEl.textContent = q ? (visible + " / " + total) : String(total);
        });
      }
      var copyBtn = document.getElementById("tx-copy");
      if (copyBtn) {
        copyBtn.addEventListener("click", function(){
          navigator.clipboard.writeText(window.location.href).then(function(){
            copyBtn.textContent = "✅ Copied!";
            setTimeout(function(){ copyBtn.textContent = "🔗 Copy Link"; }, 1800);
          }).catch(function(){});
        });
      }
      var dlBtn = document.getElementById("tx-dl");
      if (dlBtn) {
        dlBtn.addEventListener("click", function(){
          var lines = rows.map(function(r){
            var author = (r.querySelector(".tx-author") || {}).textContent || "";
            var time = (r.querySelector(".tx-time") || {}).textContent || "";
            var content = (r.querySelector(".tx-content") || {}).innerText || "";
            var embeds = Array.prototype.slice.call(r.querySelectorAll(".tx-embed")).map(function(e){ return "[Embed] " + e.innerText.replace(/\n+/g, " | "); }).join(" ");
            return "[" + time + "] " + author + ": " + [content, embeds].filter(Boolean).join(" ");
          });
          var blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "transcript-${channel}-${txId}.txt";
          a.click();
        });
      }
    })();
  </script>
</body>
</html>`;
}
