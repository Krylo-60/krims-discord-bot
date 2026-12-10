import crypto from 'crypto';
import { EmbedBuilder } from 'discord.js';
import { db, neonPool, addCoins } from '../databaseEngine.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS guild_automations (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    trigger_type TEXT NOT NULL,
    trigger_config_json TEXT DEFAULT '{}',
    conditions_json TEXT DEFAULT '{}',
    actions_json TEXT DEFAULT '[]',
    runs_count INTEGER DEFAULT 0,
    last_run_at INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );
  CREATE INDEX IF NOT EXISTS idx_guild_automations_guild ON guild_automations(guild_id);
`);

let _geminiDirectAsk = null;
const ruleCooldowns = new Map();

const VALID_TRIGGERS = new Set([
  'member_join',
  'message_keyword',
  'level_up',
  'role_added',
  'server_boost',
]);

const VALID_ACTIONS = new Set([
  'send_embed',
  'send_message',
  'add_role',
  'remove_role',
  'dm_user',
  'react_emoji',
  'give_coins',
  'ai_reply',
]);

function safeParseJson(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

function hydrateRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    enabled: !!row.enabled,
    triggerType: row.trigger_type,
    triggerConfig: safeParseJson(row.trigger_config_json, {}),
    conditions: safeParseJson(row.conditions_json, {}),
    actions: safeParseJson(row.actions_json, []),
    runsCount: Number(row.runs_count || 0),
    lastRunAt: Number(row.last_run_at || 0),
    createdAt: Number(row.created_at || 0),
  };
}

export async function initAutomationEngine({ geminiDirectAsk } = {}) {
  if (typeof geminiDirectAsk === 'function') {
    _geminiDirectAsk = geminiDirectAsk;
  }
  if (!neonPool) return;
  try {
    await neonPool.query(`
      CREATE TABLE IF NOT EXISTS guild_automations (
        id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        name TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        trigger_type TEXT NOT NULL,
        trigger_config_json TEXT DEFAULT '{}',
        conditions_json TEXT DEFAULT '{}',
        actions_json TEXT DEFAULT '[]',
        runs_count INTEGER DEFAULT 0,
        last_run_at BIGINT DEFAULT 0,
        created_at BIGINT DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_guild_automations_guild ON guild_automations(guild_id);
    `);
    const { rows } = await neonPool.query('SELECT * FROM guild_automations');
    const upsert = db.prepare(`
      INSERT INTO guild_automations (id, guild_id, name, enabled, trigger_type, trigger_config_json, conditions_json, actions_json, runs_count, last_run_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        enabled = excluded.enabled,
        trigger_type = excluded.trigger_type,
        trigger_config_json = excluded.trigger_config_json,
        conditions_json = excluded.conditions_json,
        actions_json = excluded.actions_json,
        runs_count = MAX(guild_automations.runs_count, excluded.runs_count),
        last_run_at = MAX(guild_automations.last_run_at, excluded.last_run_at)
    `);
    for (const r of rows) {
      upsert.run(
        r.id,
        r.guild_id,
        r.name,
        r.enabled ? 1 : 0,
        r.trigger_type,
        r.trigger_config_json || '{}',
        r.conditions_json || '{}',
        r.actions_json || '[]',
        Number(r.runs_count || 0),
        Number(r.last_run_at || 0),
        Number(r.created_at || Date.now())
      );
    }
    console.log(`[AutomationEngine] ⚡ Synced ${rows.length} workflows from Neon Postgres!`);
  } catch (err) {
    console.warn('[AutomationEngine] Neon sync notice:', err.message);
  }
}

async function mirrorUpsertToNeon(row) {
  if (!neonPool) return;
  try {
    await neonPool.query(
      `INSERT INTO guild_automations (id, guild_id, name, enabled, trigger_type, trigger_config_json, conditions_json, actions_json, runs_count, last_run_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         enabled = EXCLUDED.enabled,
         trigger_type = EXCLUDED.trigger_type,
         trigger_config_json = EXCLUDED.trigger_config_json,
         conditions_json = EXCLUDED.conditions_json,
         actions_json = EXCLUDED.actions_json,
         runs_count = EXCLUDED.runs_count,
         last_run_at = EXCLUDED.last_run_at`,
      [
        row.id,
        row.guild_id,
        row.name,
        row.enabled ? 1 : 0,
        row.trigger_type,
        row.trigger_config_json,
        row.conditions_json,
        row.actions_json,
        row.runs_count,
        row.last_run_at,
        row.created_at,
      ]
    );
  } catch (err) {
    console.warn('[AutomationEngine] Neon mirror notice:', err.message);
  }
}

export function listGuildAutomations(guildId) {
  const rows = db
    .prepare('SELECT * FROM guild_automations WHERE guild_id = ? ORDER BY created_at DESC')
    .all(String(guildId));
  return rows.map(hydrateRow);
}

export function getGuildAutomationById(guildId, id) {
  const row = db
    .prepare('SELECT * FROM guild_automations WHERE guild_id = ? AND id = ?')
    .get(String(guildId), String(id));
  return hydrateRow(row);
}

export async function upsertGuildAutomation(guildId, payload) {
  const gId = String(guildId || '').trim();
  if (!gId) throw new Error('guildId is required');

  const triggerType = String(payload?.triggerType || '').trim();
  if (!VALID_TRIGGERS.has(triggerType)) {
    throw new Error(`Unsupported triggerType: ${triggerType}`);
  }

  const rawActions = Array.isArray(payload?.actions) ? payload.actions : [];
  const actions = rawActions
    .filter((a) => a && VALID_ACTIONS.has(String(a.type || '')))
    .slice(0, 5)
    .map((a) => ({
      type: String(a.type),
      channelId: a.channelId ? String(a.channelId).trim() : '',
      roleId: a.roleId ? String(a.roleId).trim() : '',
      title: String(a.title || '').slice(0, 200),
      message: String(a.message || '').slice(0, 1800),
      color: /^#[0-9a-fA-F]{6}$/.test(String(a.color || '')) ? String(a.color) : '#00f2ff',
      emoji: String(a.emoji || '⚡').slice(0, 32),
      amount: Math.min(10000, Math.max(1, parseInt(a.amount || 50, 10) || 50)),
      prompt: String(a.prompt || '').slice(0, 800),
    }));

  if (!actions.length) {
    throw new Error('At least 1 valid action is required');
  }

  const existingId = payload?.id ? String(payload.id).trim() : '';
  const existing = existingId ? db.prepare('SELECT * FROM guild_automations WHERE id = ? AND guild_id = ?').get(existingId, gId) : null;

  if (!existing) {
    const count = db.prepare('SELECT COUNT(*) as c FROM guild_automations WHERE guild_id = ?').get(gId)?.c || 0;
    if (count >= 50) {
      throw new Error('Maximum 50 workflows per server reached');
    }
  }

  const id = existing ? existing.id : `wf_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const name = String(payload?.name || 'Untitled Workflow').trim().slice(0, 80) || 'Untitled Workflow';
  const enabled = payload?.enabled === false ? 0 : 1;
  const triggerConfigJson = JSON.stringify(payload?.triggerConfig || {});
  const conditionsJson = JSON.stringify(payload?.conditions || {});
  const actionsJson = JSON.stringify(actions);

  if (existing) {
    db.prepare(`
      UPDATE guild_automations
      SET name = ?, enabled = ?, trigger_type = ?, trigger_config_json = ?, conditions_json = ?, actions_json = ?
      WHERE id = ? AND guild_id = ?
    `).run(name, enabled, triggerType, triggerConfigJson, conditionsJson, actionsJson, id, gId);
  } else {
    db.prepare(`
      INSERT INTO guild_automations (id, guild_id, name, enabled, trigger_type, trigger_config_json, conditions_json, actions_json, runs_count, last_run_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(id, gId, name, enabled, triggerType, triggerConfigJson, conditionsJson, actionsJson, now);
  }

  const saved = db.prepare('SELECT * FROM guild_automations WHERE id = ?').get(id);
  await mirrorUpsertToNeon(saved);
  return hydrateRow(saved);
}

export async function toggleGuildAutomation(guildId, id, enabled) {
  const gId = String(guildId || '').trim();
  const wfId = String(id || '').trim();
  const next = enabled ? 1 : 0;
  const info = db.prepare('UPDATE guild_automations SET enabled = ? WHERE id = ? AND guild_id = ?').run(next, wfId, gId);
  if (!info.changes) throw new Error('Workflow not found');
  const saved = db.prepare('SELECT * FROM guild_automations WHERE id = ?').get(wfId);
  await mirrorUpsertToNeon(saved);
  return hydrateRow(saved);
}

export async function deleteGuildAutomation(guildId, id) {
  const gId = String(guildId || '').trim();
  const wfId = String(id || '').trim();
  const info = db.prepare('DELETE FROM guild_automations WHERE id = ? AND guild_id = ?').run(wfId, gId);
  if (neonPool) {
    await neonPool.query('DELETE FROM guild_automations WHERE id = $1 AND guild_id = $2', [wfId, gId]).catch(() => {});
  }
  return info.changes > 0;
}

function interpolate(template, ctx) {
  const user = ctx.user || ctx.member?.user || ctx.message?.author;
  const userId = user?.id || '';
  const username = user?.username || 'Member';
  const server = ctx.guild?.name || 'Discord Server';
  const channel = ctx.channel ? `<#${ctx.channel.id}>` : '#channel';
  const level = ctx.level != null ? String(ctx.level) : '1';
  const role = ctx.roleName || 'Member';
  const memberCount = ctx.guild?.memberCount != null ? String(ctx.guild.memberCount) : '0';

  return String(template || '')
    .replace(/\{user\}/gi, userId ? `<@${userId}>` : username)
    .replace(/\{username\}/gi, username)
    .replace(/\{server\}/gi, server)
    .replace(/\{channel\}/gi, channel)
    .replace(/\{level\}/gi, level)
    .replace(/\{role\}/gi, role)
    .replace(/\{memberCount\}/gi, memberCount);
}

function matchesTrigger(rule, triggerType, ctx) {
  const cfg = rule.triggerConfig || {};
  if (triggerType === 'message_keyword') {
    const content = String(ctx.message?.content || '').toLowerCase();
    const rawKw = String(cfg.keyword || '').trim().toLowerCase();
    if (!rawKw || !content) return false;
    const mode = cfg.matchMode || 'contains';
    const parts = rawKw.split(',').map((s) => s.trim()).filter(Boolean);
    if (mode === 'exact') return parts.some((k) => content.trim() === k);
    if (mode === 'starts_with') return parts.some((k) => content.trim().startsWith(k));
    return parts.some((k) => content.includes(k));
  }
  if (triggerType === 'level_up') {
    const target = parseInt(cfg.targetLevel || '0', 10);
    if (!target) return true;
    return Number(ctx.level || 0) === target;
  }
  if (triggerType === 'role_added') {
    const targetRoleId = String(cfg.roleId || '').trim();
    if (!targetRoleId) return true;
    return String(ctx.roleId || '') === targetRoleId;
  }
  return true;
}

function matchesConditions(rule, ctx) {
  const cond = rule.conditions || {};
  if (cond.channelId && ctx.channel?.id && String(cond.channelId).trim() !== String(ctx.channel.id)) {
    return false;
  }
  if (cond.hasRoleId && ctx.member?.roles?.cache && !ctx.member.roles.cache.has(String(cond.hasRoleId).trim())) {
    return false;
  }
  if (cond.notHasRoleId && ctx.member?.roles?.cache && ctx.member.roles.cache.has(String(cond.notHasRoleId).trim())) {
    return false;
  }
  if (cond.minLevel && Number(ctx.level || 0) < Number(cond.minLevel)) {
    return false;
  }
  const cdSec = Math.max(2, parseInt(cond.cooldownSec || '5', 10) || 5);
  const cdKey = `${rule.id}:${ctx.user?.id || ctx.guild?.id || 'global'}`;
  const last = ruleCooldowns.get(cdKey) || 0;
  if (Date.now() - last < cdSec * 1000) {
    return false;
  }
  ruleCooldowns.set(cdKey, Date.now());
  return true;
}

async function resolveChannel(guild, preferredId, fallbackChannel) {
  if (preferredId) {
    const ch = guild.channels?.cache?.get(preferredId) || (await guild.channels?.fetch?.(preferredId).catch(() => null));
    if (ch && typeof ch.send === 'function') return ch;
  }
  if (fallbackChannel && typeof fallbackChannel.send === 'function') return fallbackChannel;
  const sys = guild.systemChannel;
  if (sys && typeof sys.send === 'function') return sys;
  return null;
}

export async function executeRuleActions(rule, ctx) {
  const guild = ctx.guild;
  const user = ctx.user || ctx.member?.user || ctx.message?.author;
  const member = ctx.member || ctx.message?.member;

  for (const action of (rule.actions || []).slice(0, 5)) {
    try {
      if (action.type === 'send_embed') {
        const ch = await resolveChannel(guild, action.channelId, ctx.channel);
        if (!ch) continue;
        const embed = new EmbedBuilder()
          .setColor(parseInt(String(action.color || '#00f2ff').replace('#', ''), 16) || 0x00f2ff)
          .setTitle(interpolate(action.title || rule.name, ctx).slice(0, 256))
          .setDescription(interpolate(action.message || 'Workflow triggered!', ctx).slice(0, 4000))
          .setFooter({ text: 'Powered by Krims Automation Studio • custom-bot.krims-code.net' });
        await ch.send({ embeds: [embed] }).catch(() => {});
      } else if (action.type === 'send_message') {
        const ch = await resolveChannel(guild, action.channelId, ctx.channel);
        if (!ch) continue;
        const txt = interpolate(action.message || '⚡ Workflow triggered!', ctx).slice(0, 1900);
        if (txt) await ch.send({ content: txt }).catch(() => {});
      } else if (action.type === 'add_role' && action.roleId && member?.roles?.add) {
        await member.roles.add(action.roleId, `Krims Automation: ${rule.name}`).catch(() => {});
      } else if (action.type === 'remove_role' && action.roleId && member?.roles?.remove) {
        await member.roles.remove(action.roleId, `Krims Automation: ${rule.name}`).catch(() => {});
      } else if (action.type === 'dm_user' && user?.send) {
        const txt = interpolate(action.message || `Hello {user}, welcome to {server}!`, ctx).slice(0, 1900);
        await user.send({ content: txt }).catch(() => {});
      } else if (action.type === 'react_emoji' && ctx.message?.react) {
        await ctx.message.react(action.emoji || '⚡').catch(() => {});
      } else if (action.type === 'give_coins' && user?.id) {
        await addCoins(user.id, action.amount || 50);
      } else if (action.type === 'ai_reply' && _geminiDirectAsk) {
        const ch = await resolveChannel(guild, action.channelId, ctx.channel);
        if (!ch) continue;
        const sysPrompt = interpolate(
          action.prompt || `You are Krims Code AI inside ${guild?.name || 'Discord'}. Reply helpfully and concisely.`,
          ctx
        );
        const userInput = ctx.message?.content || interpolate(action.message || 'Greet {username}!', ctx);
        const reply = await _geminiDirectAsk(userInput, sysPrompt, guild?.name || '', guild?.id || null, user?.id || null, user?.username || '');
        if (reply) await ch.send({ content: String(reply).slice(0, 1900) }).catch(() => {});
      }
    } catch (actErr) {
      console.warn(`[AutomationEngine] Action ${action.type} failed for ${rule.id}:`, actErr.message);
    }
  }

  const now = Date.now();
  db.prepare('UPDATE guild_automations SET runs_count = runs_count + 1, last_run_at = ? WHERE id = ?').run(now, rule.id);
  if (neonPool) {
    neonPool.query('UPDATE guild_automations SET runs_count = runs_count + 1, last_run_at = $1 WHERE id = $2', [now, rule.id]).catch(() => {});
  }
}

export async function evaluateAutomations(triggerType, ctx) {
  if (!ctx?.guild?.id) return 0;
  // Anti-loop shield: never trigger on bots
  if (ctx.user?.bot || ctx.member?.user?.bot || ctx.message?.author?.bot) return 0;

  const rules = listGuildAutomations(ctx.guild.id).filter((r) => r.enabled && r.triggerType === triggerType);
  if (!rules.length) return 0;

  let executed = 0;
  for (const rule of rules) {
    if (!matchesTrigger(rule, triggerType, ctx)) continue;
    if (!matchesConditions(rule, ctx)) continue;
    await executeRuleActions(rule, ctx);
    executed++;
  }
  return executed;
}

export async function testAutomationRule(guild, rule, channelId, user) {
  const ch = await resolveChannel(guild, channelId, guild.systemChannel);
  await executeRuleActions(rule, {
    guild,
    channel: ch,
    user: user || { id: guild.ownerId, username: 'TestUser' },
    level: 10,
    roleName: 'VIP',
  });
  return { ok: true, channelId: ch?.id || null };
}
