import { ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { db } from '../databaseEngine.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS server_stat_counters (
    guild_id TEXT PRIMARY KEY,
    category_id TEXT,
    members_channel_id TEXT,
    online_channel_id TEXT,
    boosts_channel_id TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL DEFAULT 0
  )
`);

const lastRenameAt = new Map();
const pendingTimers = new Map();
const MIN_RENAME_INTERVAL_MS = 6 * 60 * 1000; // Respect Discord's 2 renames per 10 min limit

function getCounterConfig(guildId) {
  return db.prepare('SELECT * FROM server_stat_counters WHERE guild_id = ?').get(guildId);
}

async function computeCounts(guild) {
  let memberCount = guild.memberCount || 0;
  let onlineCount = 0;

  try {
    const detailed = await guild.fetch().catch(() => null);
    if (detailed) {
      if (detailed.approximateMemberCount) memberCount = Math.max(memberCount, detailed.approximateMemberCount);
      if (typeof detailed.approximatePresenceCount === 'number') {
        onlineCount = detailed.approximatePresenceCount;
      }
    }
  } catch {}

  if (onlineCount === 0 && guild.members?.cache?.size) {
    onlineCount = guild.members.cache.filter(
      (m) => m.presence && m.presence.status && m.presence.status !== 'offline'
    ).size;
  }

  const boostCount = guild.premiumSubscriptionCount || 0;
  return { memberCount, onlineCount, boostCount };
}

async function renameIfChanged(guild, channelId, targetName) {
  if (!channelId) return false;
  const ch = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
  if (!ch) return false;
  if (ch.name === targetName) return false;
  await ch.setName(targetName).catch(() => {});
  return true;
}

export async function refreshGuildStatCounters(guild, force = false) {
  if (!guild) return { ok: false, reason: 'no_guild' };
  const cfg = getCounterConfig(guild.id);
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'not_enabled' };

  const now = Date.now();
  const prev = lastRenameAt.get(guild.id) || 0;
  if (!force && now - prev < MIN_RENAME_INTERVAL_MS) {
    return { ok: false, reason: 'cooldown' };
  }

  const { memberCount, onlineCount, boostCount } = await computeCounts(guild);
  const changed = [];
  if (await renameIfChanged(guild, cfg.members_channel_id, `👥 Members: ${memberCount.toLocaleString()}`)) changed.push('members');
  if (await renameIfChanged(guild, cfg.online_channel_id, `🟢 Online: ${onlineCount.toLocaleString()}`)) changed.push('online');
  if (await renameIfChanged(guild, cfg.boosts_channel_id, `🚀 Boosts: ${boostCount.toLocaleString()}`)) changed.push('boosts');

  if (changed.length > 0) {
    lastRenameAt.set(guild.id, now);
  }
  db.prepare('UPDATE server_stat_counters SET updated_at = ? WHERE guild_id = ?').run(now, guild.id);
  return { ok: true, memberCount, onlineCount, boostCount, changed };
}

export async function setupStatCounters(guild) {
  const { memberCount, onlineCount, boostCount } = await computeCounts(guild);
  const lockedPerms = [
    {
      id: (guild.roles?.everyone?.id || guild.id),
      deny: [PermissionFlagsBits.Connect],
      allow: [PermissionFlagsBits.ViewChannel],
    },
  ];

  const existing = getCounterConfig(guild.id);
  if (existing && existing.enabled) {
    const mCh = existing.members_channel_id && await guild.channels.fetch(existing.members_channel_id).catch(() => null);
    const oCh = existing.online_channel_id && await guild.channels.fetch(existing.online_channel_id).catch(() => null);
    const bCh = existing.boosts_channel_id && await guild.channels.fetch(existing.boosts_channel_id).catch(() => null);
    if (mCh && oCh && bCh) {
      await refreshGuildStatCounters(guild, true);
      return { alreadyExists: true, memberCount, onlineCount, boostCount, cfg: existing };
    }
  }

  const category = await guild.channels.create({
    name: '📊 SERVER STATS',
    type: ChannelType.GuildCategory,
    position: 0,
    permissionOverwrites: lockedPerms,
  });

  const membersCh = await guild.channels.create({
    name: `👥 Members: ${memberCount.toLocaleString()}`,
    type: ChannelType.GuildVoice,
    parent: category.id,
    permissionOverwrites: lockedPerms,
  });

  const onlineCh = await guild.channels.create({
    name: `🟢 Online: ${onlineCount.toLocaleString()}`,
    type: ChannelType.GuildVoice,
    parent: category.id,
    permissionOverwrites: lockedPerms,
  });

  const boostsCh = await guild.channels.create({
    name: `🚀 Boosts: ${boostCount.toLocaleString()}`,
    type: ChannelType.GuildVoice,
    parent: category.id,
    permissionOverwrites: lockedPerms,
  });

  const now = Date.now();
  db.prepare(`
    INSERT INTO server_stat_counters (guild_id, category_id, members_channel_id, online_channel_id, boosts_channel_id, enabled, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      category_id = excluded.category_id,
      members_channel_id = excluded.members_channel_id,
      online_channel_id = excluded.online_channel_id,
      boosts_channel_id = excluded.boosts_channel_id,
      enabled = 1,
      updated_at = excluded.updated_at
  `).run(guild.id, category.id, membersCh.id, onlineCh.id, boostsCh.id, now);

  lastRenameAt.set(guild.id, now);
  return { alreadyExists: false, memberCount, onlineCount, boostCount, categoryId: category.id };
}

export async function disableStatCounters(guild) {
  const cfg = getCounterConfig(guild.id);
  if (!cfg) return false;

  for (const chId of [cfg.members_channel_id, cfg.online_channel_id, cfg.boosts_channel_id, cfg.category_id]) {
    if (!chId) continue;
    const ch = await guild.channels.fetch(chId).catch(() => null);
    if (ch) await ch.delete('Stat counters disabled').catch(() => {});
  }

  db.prepare('UPDATE server_stat_counters SET enabled = 0, updated_at = ? WHERE guild_id = ?').run(Date.now(), guild.id);
  return true;
}

function scheduleGuildRefresh(guild) {
  if (!guild) return;
  const cfg = getCounterConfig(guild.id);
  if (!cfg || !cfg.enabled) return;
  if (pendingTimers.has(guild.id)) return;

  const timer = setTimeout(() => {
    pendingTimers.delete(guild.id);
    refreshGuildStatCounters(guild).catch(() => {});
  }, MIN_RENAME_INTERVAL_MS);
  pendingTimers.set(guild.id, timer);
}

export function startServerStatCounters(client) {
  const runAll = async () => {
    const rows = db.prepare('SELECT guild_id FROM server_stat_counters WHERE enabled = 1').all();
    for (const row of rows) {
      const guild = client.guilds.cache.get(row.guild_id);
      if (guild) await refreshGuildStatCounters(guild).catch(() => {});
    }
  };

  setTimeout(() => runAll().catch(() => {}), 20 * 1000);
  setInterval(() => runAll().catch(() => {}), 10 * 60 * 1000);

  client.on('guildMemberAdd', (member) => scheduleGuildRefresh(member.guild));
  client.on('guildMemberRemove', (member) => scheduleGuildRefresh(member.guild));
  console.log('[StatCounters] 📊 Auto-updating server stat counters engine active!');
}

export async function handleStatCountersPrefix(message, args) {
  const sub = (args[0] || 'setup').toLowerCase();
  const isStaff =
    message.author.id === '1414143825538191373' ||
    message.author.id === message.guild?.ownerId ||
    message.member?.permissions?.has(PermissionFlagsBits.ManageChannels) ||
    message.member?.permissions?.has(PermissionFlagsBits.Administrator);

  if (!isStaff) {
    return message.reply('❌ You need `Manage Channels` permission to configure Server Stat Counters.');
  }

  if (sub === 'disable' || sub === 'off' || sub === 'remove') {
    const removed = await disableStatCounters(message.guild);
    return message.reply(removed
      ? '🗑️ **Server Stat Counters disabled** and counter channels removed.'
      : 'ℹ️ Server Stat Counters are not currently active in this server.');
  }

  if (sub === 'refresh' || sub === 'update') {
    const res = await refreshGuildStatCounters(message.guild, true);
    if (!res.ok) {
      return message.reply('ℹ️ Stat counters are not set up yet. Run `!statcounters setup` first!');
    }
    return message.reply(`🔄 **Stat Counters Refreshed!** Members: \`${res.memberCount}\` • Online: \`${res.onlineCount}\` • Boosts: \`${res.boostCount}\``);
  }

  const res = await setupStatCounters(message.guild);
  const embed = new EmbedBuilder()
    .setColor(0x00F2FF)
    .setTitle('📊 Server Stat Counters Active!')
    .setDescription(
      `Locked voice counter channels have been created and will **auto-update every 10 minutes** (and on member joins/leaves):\n\n` +
      `• 👥 **Members:** \`${res.memberCount.toLocaleString()}\`\n` +
      `• 🟢 **Online:** \`${res.onlineCount.toLocaleString()}\`\n` +
      `• 🚀 **Boosts:** \`${res.boostCount.toLocaleString()}\`\n\n` +
      `Commands: \`!statcounters refresh\` • \`!statcounters disable\``
    )
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}
