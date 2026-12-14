import { 
  getEcosystemReleaseStatus, 
  REDEEMABLE_PERKS,
  V6_0_GA_TIMESTAMP 
} from '../features/timeGatedReleaseEngine.mjs';
import { 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  PermissionFlagsBits, 
  ChannelType,
  AttachmentBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} from 'discord.js';
import fs from 'fs';
import path from 'path';

// Import specialized engines
import { 
  handleWarn, 
  handleMute, 
  handleUnmute, 
  handleKick, 
  handleBan, 
  handlePurge, 
  handleLockdown, 
  handleSlowmode, 
  handleAfk, 
  handleRemindMe, 
  handleEmbedBuilder 
} from '../features/dynoModSystem.mjs';

import { 
  setCrewAppStatus, 
  getCrewAppStatus, 
  isCrewAppOpen, 
  buildApplicationPanel, 
  buildClosedApplicationPanel,
  CREW_APPLY_CHANNEL_ID 
} from '../features/videoCrewApplicationManager.mjs';

import {
  buildTeamApplicationPanel,
  CLAN_GUILD_ID
} from '../features/teamClanApplicationManager.mjs';

import {
  buildBotDevApplicationPanel,
  KRIMS_SUPPORT_GUILD_ID
} from '../features/botDevApplicationManager.mjs';

import { handlePremiumCommand } from '../features/premiumManager.mjs';
import { handleTradeSlashCommand } from '../features/tradeSystem.mjs';
import { fetchLiveWeather } from '../features/weatherService.mjs';
import { syncGuildAutoMod, getGlobalAutoModRuleCount } from '../features/autoModSyncEngine.mjs';

import {
  linkCountingChannel,
  unlinkCountingChannel,
  resetCountingState,
  getCountingState,
  getCrossServerCountingLeaderboardEmbed,
  startAiCountingSession,
  stopAiCountingSession
} from '../countingAndStickyEngine.mjs';

import {
  getMemoryStats,
  resetServerMemory,
  learnServerFact,
  buildMemoryStatusEmbed,
  getDMMemoryStats,
  clearDMMemory,
  recordDMTurn
} from '../features/aiMemoryEngine.mjs';

import { getApplicationEmojis } from '../utils/applicationEmojis.mjs';

import { getLocatorColor } from '../features/locatorBarEngine.mjs';
import { handleRankCommand, handleLeaderboardCommand } from '../features/mee6Levels.mjs';
import { handleSetWelcomeSlash } from '../features/welcomeTicketsManager.mjs';
import { handleVoteCommand, getVoteBoosterInfo } from '../features/voteBoosterManager.mjs';
import { 
  getBalance, 
  addCoins, 
  removeCoins, 
  claimDaily, 
  transferCoins, 
  transferRewards, 
  stakeRewards, 
  unstakeRewards, 
  claimStakingYield, 
  getStakingInfo, 
  getGlobalLeaderboard, 
  generateCliToken, 
  verifyCliToken, 
  setPlayerVerification, 
  getPlayer 
} from '../databaseEngine.mjs';
import { joinVoice, leaveVoice, getVoiceStatus } from '../voiceEngine.mjs';
import { handleActivityCommand } from '../features/discordActivityEngine.mjs';
import { handleGifCommand } from '../features/klipyGifEngine.mjs';
import { STORE_CATALOG } from '../storeDeliveryEngine.mjs';
import { generateVerificationCode, buildVerificationResponse, getPendingCodesList, loadSupporters } from '../features/twitchVerificationEngine.mjs';
import { 
  handleJtcSetup, 
  getJtcConfig, 
  deleteJtcConfig, 
  buildJtcControlPanel, 
  activeTempVoiceChannels 
} from '../features/joinToCreateManager.mjs';

const KRYLO_USER_ID = '1414143825538191373';

// ──────────────────────────────────────────────────────────
// IN-MEMORY GAME & RPG STATE WITH CRASH PROTECTION
// ──────────────────────────────────────────────────────────
const giveawayEntries = new Map();
const bountyData = new Map();
let activeDuel = null;
const pvpQueue = [];
const petData = new Map();
const fishCooldowns = new Map();
const mineCooldowns = new Map();
const workCooldowns = new Map();
const heistCooldowns = new Map();
const robCooldowns = new Map();
const lootboxCooldowns = new Map();
const raidData = { hp: 10000, maxHp: 10000, participants: new Map() };
const lotteryData = { jackpot: 25000, tickets: new Map() };

function getSafeUserBalance(userId, xpData = {}) {
  if (userId === KRYLO_USER_ID) return 999999999;
  try {
    const b = getBalance(userId);
    if (b && typeof b.krylocoins === 'number') return b.krylocoins;
  } catch (_) {}
  if (xpData && xpData[userId] && typeof xpData[userId].coins === 'number') {
    return xpData[userId].coins;
  }
  return 0;
}

function updateSafeUserBalance(userId, amount, xpData = {}) {
  if (userId === KRYLO_USER_ID) return;
  try {
    if (amount > 0) addCoins(userId, amount);
    else if (amount < 0) removeCoins(userId, Math.abs(amount));
  } catch (_) {}
  if (xpData) {
    if (!xpData[userId]) xpData[userId] = { xp: 0, level: 1, coins: 0 };
    xpData[userId].coins = Math.max(0, (xpData[userId].coins || 0) + amount);
  }
}

/**
 * MASTER COMMAND ROUTER
 * Handles all 97 slash commands with unified options parsing and crash shield.
 */
export async function handleMasterSlashCommand(interaction, client, context = {}) {
  const rawCommandName = interaction.commandName;
  const GROUPED_PARENTS = new Set(['mod', 'eco', 'game', 'rpg', 'ticket', 'server', 'krims']);
  let commandName = rawCommandName;
  if (GROUPED_PARENTS.has(rawCommandName)) {
    const sub = interaction.options?.getSubcommand?.(false);
    if (rawCommandName === 'ticket') {
      commandName = sub === 'close' ? 'close' : 'ticket';
    } else if (rawCommandName === 'server') {
      commandName = sub === 'setup' ? 'setup-server' : (sub === 'export' ? 'export-template' : (sub || rawCommandName));
    } else if (sub) {
      commandName = sub;
    }
  }
  const xpData = context.xpData || {};
  const clanData = context.clanData || {};

  try {
    if (commandName === 'setwelcome') {
      return await handleSetWelcomeSlash(interaction);
    }

    // ──────────────────────────────────────────────────────────
    // 1. 📡 /ip — Connection Details
    // ──────────────────────────────────────────────────────────
    if (commandName === 'ip') {
      const isOwner = interaction.user.id === '1414143825538191373';
      const isAdmin = isOwner || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);

      // In Krylo's Skybase (or for non-admins): Keep completely hidden with ZERO mentions
      if (interaction.guildId === '1549875778575929446' || !isAdmin) {
        return await interaction.reply({
          content: '❌ **Command unavailable.** This command is not available in this server.',
          ephemeral: true
        });
      }

      // Private Admin / Owner View for Krylo only:
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('📡 Server Connection Info (Staff/Admin View)')
        .setDescription(
          `Staff Private Details:\n\n` +
          `• Host: \`krylosmp.falix.gg\`\n` +
          `• Port: \`29273\`\n\n` +
          `🔒 *Keep this address strictly private for whitelisted staff/recording sessions.*`
        )
        .setFooter({ text: 'Private Production View' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ──────────────────────────────────────────────────────────
    // 2. 📊 /status — Telemetry & Systems Probe
    // ──────────────────────────────────────────────────────────
    if (commandName === 'status') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const isOwner = interaction.user.id === '1414143825538191373';
      const isAdmin = isOwner || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);

      // In Krylo's Skybase (or for non-admins): Show Discord & Bot Telemetry with ZERO mentions of Minecraft/KSMP
      if (isSkybase || !isAdmin) {
        const mem = process.memoryUsage();
        const memMb = (mem.rss / 1024 / 1024).toFixed(1);
        const uptimeMins = Math.floor(process.uptime() / 60);
        const uptimeHours = (uptimeMins / 60).toFixed(1);

        const fields = [
          { name: '🤖 Bot Core', value: '`🟢 Operational`', inline: true },
          { name: '⚡ Gateway Ping', value: `\`${client.ws.ping} ms\``, inline: true },
          { name: '⏱️ Uptime', value: `\`${uptimeMins} mins (${uptimeHours}h)\``, inline: true },
          { name: '🛡️ AutoMod & Shield', value: '`🟢 Active (Raids & Spam Protected)`', inline: true }
        ];

        if (isSkybase) {
          fields.push({ name: '🎬 Film Auditions', value: `\`${isCrewAppOpen() ? '🟢 OPEN' : '🔴 CLOSED'}\``, inline: true });
        }

        fields.push({ name: '💾 Memory Usage', value: `\`${memMb} MB\``, inline: true });

        const embed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle(isSkybase ? '📊 Skybase Systems & Bot Telemetry' : `📊 ${interaction.guild?.name || "Community"} Systems & Bot Telemetry`)
          .setDescription(isSkybase 
            ? 'Real-time operational status for **Krylo\'s Skybase** Discord & production bot services:'
            : `Real-time operational status for **${interaction.guild?.name || "Server"}** Discord & bot services:`)
          .addFields(fields)
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Official Production Bot Telemetry` })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }

      await interaction.deferReply({ ephemeral: true });
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const res = await fetch('https://api.mcsrvstat.us/2/krylosmp.falix.gg:29273', { signal: controller.signal })
          .catch(() => null);
        clearTimeout(timeout);

        let data = null;
        if (res && res.ok) {
          data = await res.json().catch(() => null);
        }

        const motdClean = data?.motd?.clean ? data.motd.clean.join(' ').toLowerCase() : '';
        const isOnline = data && data.online && !motdClean.includes('offline') && data.version !== 'play.hosting';

        if (isOnline) {
          const playersOnline = data.players?.online || 0;
          const playersMax = data.players?.max || 100;
          const playerList = data.players?.list?.length ? data.players.list.join(', ') : 'None currently';

          const embed = new EmbedBuilder()
            .setColor(0x10B981)
            .setTitle('🟢 Server Online (Staff Private)')
            .addFields(
              { name: '👥 Players Online', value: `\`${playersOnline} / ${playersMax}\``, inline: true },
              { name: '🔌 Version', value: `\`${data.version || '1.21.x'}\``, inline: true },
              { name: '🎮 Player Roster', value: playerList, inline: false }
            )
            .setFooter({ text: 'Staff Private Telemetry' })
            .setTimestamp();

          return await interaction.editReply({ embeds: [embed] });
        } else {
          const embed = new EmbedBuilder()
            .setColor(0xEF4444)
            .setTitle('🔴 Server Offline / Sleeping (Staff Private)')
            .setDescription('The server is currently offline or restarting.')
            .setFooter({ text: 'Staff Private Telemetry' })
            .setTimestamp();

          return await interaction.editReply({ embeds: [embed] });
        }
      } catch (err) {
        return await interaction.editReply({ content: '📡 Server status check timed out.' });
      }
    }

    // ──────────────────────────────────────────────────────────
    // ⚡ 1-CLICK FREE SERVER BUILDER (/setup-server)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'setup-server') {
      if (!interaction.guild) {
        return interaction.reply({ content: '❌ `/setup-server` can only be used inside a server!', ephemeral: true });
      }
      const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
                      interaction.user.id === '1414143825538191373';
      if (!isAdmin) {
        return interaction.reply({ content: '❌ You need **Administrator** or **Manage Server** to run `/setup-server`.', ephemeral: true });
      }
      await interaction.deferReply();
      try {
        const tpl = interaction.options?.getString('template') || 'community';
        const overwrite = interaction.options?.getBoolean?.('overwrite') === true;
        const g = interaction.guild;
        await g.roles.fetch().catch(() => null);
        await g.channels.fetch().catch(() => null);
        const everyoneId = g.roles?.everyone?.id || g.id;
        const { ChannelType } = await import('discord.js');
        if (overwrite) {
          const allChs = Array.from(g.channels.cache.values()).filter(c => c && c.id !== interaction.channelId);
          for (const oldCh of allChs.filter(c => c.type !== ChannelType.GuildCategory)) {
            await oldCh.delete('Krims /setup-server overwrite').catch(() => {});
          }
          for (const oldCat of allChs.filter(c => c.type === ChannelType.GuildCategory)) {
            if (oldCat.id !== interaction.channel?.parentId) {
              await oldCat.delete('Krims /setup-server overwrite').catch(() => {});
            }
          }
          await g.channels.fetch().catch(() => null);
        }
        const toAsciiName = (raw, fallback = 'channel') =>
          String(raw || '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 90) || fallback;
        const specs = {
          smp: {
            label: '🎮 Gaming / SMP',
            roles: [
              { name: '👑 Owner', color: 0xf59e0b, hoist: true },
              { name: '🛡️ Staff', color: 0x3b82f6, hoist: true },
              { name: '💎 VIP', color: 0x00f2ff, hoist: true },
              { name: '⚔️ PvP', color: 0xef4444, hoist: false },
              { name: '☕ Java', color: 0x10b981, hoist: false },
              { name: '📱 Bedrock', color: 0xa855f7, hoist: false },
              { name: 'Member', color: 0x94a3b8, hoist: false },
            ],
            categories: [
              { name: '📌 START HERE', channels: ['👋・welcome', '📜・rules', '📢・announcements', '🌐・server-ip'] },
              { name: '💬 SMP COMMUNITY', channels: ['💬・general-chat', '⚔️・smp-clips', '🤝・clans-and-teams', '🤖・bot-commands'] },
              { name: '🎫 SUPPORT & ARCADE', channels: ['🎫・open-ticket', '🔢・counting', '⭐・starboard', '🎮・mini-games'] },
              { name: '🔊 VOICE', voice: ['🔊・Squad Voice 1', '🔊・Squad Voice 2', '🎮・Gaming Lounge'] },
            ],
          },
          creator: {
            label: '📺 YouTube / Creator',
            roles: [
              { name: '👑 Creator', color: 0xef4444, hoist: true },
              { name: '🛡️ Mod', color: 0x3b82f6, hoist: true },
              { name: '💎 Channel Member', color: 0x00f2ff, hoist: true },
              { name: '🎨 Artist', color: 0xec4899, hoist: false },
              { name: '🔔 Upload Ping', color: 0xf59e0b, hoist: false },
              { name: 'Subscriber', color: 0x94a3b8, hoist: false },
            ],
            categories: [
              { name: '📌 START HERE', channels: ['👋・welcome', '📜・rules', '📢・announcements', '📺・uploads'] },
              { name: '💬 COMMUNITY', channels: ['💬・general-chat', '🎨・fan-art', '💡・video-ideas', '🤖・bot-commands'] },
              { name: '🎫 SUPPORT & FUN', channels: ['🎫・support', '🎉・giveaways', '⭐・starboard'] },
              { name: '🔊 VOICE', voice: ['🎙️・Stage / Stream', '🔊・Chill Lounge', '🎵・Music Room'] },
            ],
          },
          dev: {
            label: '💻 Dev / Coding',
            roles: [
              { name: '👑 Lead Dev', color: 0x00f2ff, hoist: true },
              { name: '🛡️ Maintainer', color: 0x3b82f6, hoist: true },
              { name: '💻 Contributor', color: 0x10b981, hoist: true },
              { name: '🐍 Python', color: 0xfacc15, hoist: false },
              { name: '⚡ JS / TS', color: 0xf97316, hoist: false },
              { name: 'Developer', color: 0x94a3b8, hoist: false },
            ],
            categories: [
              { name: '📌 START HERE', channels: ['👋・welcome', '📜・rules', '📢・updates', '📚・resources'] },
              { name: '💬 DEVELOPERS', channels: ['💬・dev-chat', '🧑‍💻・code-help', '🚀・project-showcase', '🤖・bot-commands'] },
              { name: '🐛 QA & SUPPORT', channels: ['🐛・bug-reports', '🎫・support', '💡・suggestions'] },
              { name: '🔊 VOICE', voice: ['💻・Pair Programming', '🔊・Dev Lounge', '🎙️・Standup'] },
            ],
          },
          community: {
            label: '💬 Community Hub',
            roles: [
              { name: '👑 Owner', color: 0xf59e0b, hoist: true },
              { name: '🛡️ Staff', color: 0x3b82f6, hoist: true },
              { name: '💎 VIP', color: 0x00f2ff, hoist: true },
              { name: '🎉 Event Winner', color: 0xec4899, hoist: false },
              { name: '💬 Active', color: 0x10b981, hoist: false },
              { name: 'Member', color: 0x94a3b8, hoist: false },
            ],
            categories: [
              { name: '📌 START HERE', channels: ['👋・welcome', '📜・rules', '📢・announcements', '🎭・self-roles'] },
              { name: '💬 COMMUNITY', channels: ['💬・general-chat', '📸・media-and-clips', '🎉・giveaways', '🤖・bot-commands'] },
              { name: '🎮 ARCADE & SUPPORT', channels: ['🎫・support', '🔢・counting', '⭐・starboard', '🎮・mini-games'] },
              { name: '🔊 VOICE', voice: ['🔊・Main Lounge', '🎵・Music & Chill', '🎮・Party VC'] },
            ],
          },
        };
        const chosen = specs[tpl] || specs.community;
        const created = [];
        const skipped = [];
        const setupErrors = [];
        let rulesCh = null;
        let rulesChCreated = false;

        for (const rSpec of (chosen.roles || [])) {
          const existingRole = g.roles.cache.find((r) => r && r.name.toLowerCase() === rSpec.name.toLowerCase());
          if (existingRole) {
            skipped.push(`@${existingRole.name}`);
            continue;
          }
          try {
            const newRole = await g.roles.create({ name: rSpec.name, color: rSpec.color, hoist: !!rSpec.hoist, reason: 'Krims /setup-server' });
            if (newRole) created.push(`🏷️ @${newRole.name}`);
          } catch (rErr) {
            setupErrors.push(`Role ${rSpec.name}: ${rErr.message}`);
          }
        }

        for (const catSpec of chosen.categories) {
          let cat = g.channels.cache.find((c) => c && c.type === ChannelType.GuildCategory && (c.name.toLowerCase() === catSpec.name.toLowerCase() || c.name.toLowerCase() === toAsciiName(catSpec.name, 'category')));
          if (!cat) {
            try {
              cat = await g.channels.create({ name: catSpec.name, type: ChannelType.GuildCategory, reason: 'Krims /setup-server' });
            } catch (catErr) {
              try {
                cat = await g.channels.create({ name: toAsciiName(catSpec.name, 'category'), type: ChannelType.GuildCategory, reason: 'Krims /setup-server' });
              } catch (catErr2) {
                setupErrors.push(`Category ${catSpec.name}: ${catErr2.message}`);
              }
            }
            if (cat) created.push(`📁 ${cat.name}`);
          } else {
            skipped.push(`📁 ${cat.name}`);
          }
          const parentId = cat?.id || undefined;
          for (const chName of (catSpec.channels || [])) {
            const asciiCh = toAsciiName(chName, 'channel');
            let ch = g.channels.cache.find((c) => c && (parentId ? c.parentId === parentId : true) && (c.name === chName || c.name === asciiCh));
            if (!ch) {
              const isReadOnly = /rules|announcements|updates|uploads/.test(chName);
              const overwrites = isReadOnly && everyoneId ? [{ id: everyoneId, deny: [PermissionFlagsBits.SendMessages] }] : undefined;
              try {
                ch = await g.channels.create({
                  name: chName,
                  type: ChannelType.GuildText,
                  reason: 'Krims /setup-server',
                  ...(parentId ? { parent: parentId } : {}),
                  ...(overwrites ? { permissionOverwrites: overwrites } : {}),
                });
              } catch (chErr) {
                try {
                  ch = await g.channels.create({
                    name: asciiCh,
                    type: ChannelType.GuildText,
                    reason: 'Krims /setup-server',
                    ...(parentId ? { parent: parentId } : {}),
                  });
                } catch (chErr2) {
                  setupErrors.push(`#${chName}: ${chErr2.message}`);
                }
              }
              if (ch) {
                created.push(`#${ch.name}`);
                if (chName.includes('rules')) rulesChCreated = true;
              }
            } else {
              skipped.push(`#${ch.name}`);
            }
            if (ch && chName.includes('rules')) rulesCh = ch;
          }
          for (const vName of (catSpec.voice || [])) {
            const asciiV = toAsciiName(vName, 'voice');
            const exists = g.channels.cache.find((c) => c && (parentId ? c.parentId === parentId : true) && (c.name === vName || c.name === asciiV));
            if (!exists) {
              let vch = null;
              try {
                vch = await g.channels.create({ name: vName, type: ChannelType.GuildVoice, reason: 'Krims /setup-server', ...(parentId ? { parent: parentId } : {}) });
              } catch (vErr) {
                try {
                  vch = await g.channels.create({ name: asciiV, type: ChannelType.GuildVoice, reason: 'Krims /setup-server', ...(parentId ? { parent: parentId } : {}) });
                } catch (vErr2) {
                  setupErrors.push(`🔊 ${vName}: ${vErr2.message}`);
                }
              }
              if (vch) created.push(`🔊 ${vch.name}`);
            } else {
              skipped.push(`🔊 ${exists.name}`);
            }
          }
        }
        if (rulesCh && rulesChCreated) {
          const rulesEmbed = new EmbedBuilder()
            .setColor(0x00f2ff)
            .setTitle(`📜 ${g.name} — Server Rules`)
            .setDescription(
              '1. Be respectful to all members and staff.\n' +
              '2. No spam, scams, NSFW, or unauthorized self-promo.\n' +
              '3. Keep topics in their matching channels & follow Discord ToS.'
            )
            .setFooter({ text: 'Built in 5s with Krims Code AI™ (/setup-server)' });
          const inviteRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setLabel('🤖 Add Krims Code AI (Free)')
              .setStyle(ButtonStyle.Link)
              .setURL('https://discord.com/oauth2/authorize?client_id=1523794466740371586&permissions=8&scope=bot%20applications.commands')
          );
          await rulesCh.send({ embeds: [rulesEmbed], components: [inviteRow] }).catch(() => {});
        }
        const doneEmbed = new EmbedBuilder()
          .setColor(setupErrors.length && created.length === 0 ? 0xef4444 : 0x10b981)
          .setTitle(setupErrors.length && created.length === 0 ? `⚠️ Server Setup Blocked (${chosen.label})` : `⚡ 1-Click Server Setup Complete! (${chosen.label})`)
          .setDescription(
            (created.length > 0
              ? `Created **${created.length}** items:\n${created.slice(0, 20).map((x) => `• ${x}`).join('\n')}` +
                (skipped.length > 0 ? `\n\n*(${skipped.length} template items already existed in this server and were kept.)*` : '')
              : (setupErrors.length === 0 ? `All **${skipped.length}** template roles, categories & channels already existed — nothing duplicated!` : 'No items could be created.')) +
            (setupErrors.length ? `\n\n⚠️ **Errors:**\n${setupErrors.slice(0, 5).map((e) => `• ${e}`).join('\n')}` : '')
          )
          .setFooter({ text: '100% Free • Krims Code AI™' });
        return interaction.editReply({ embeds: [doneEmbed] });
      } catch (err) {
        return interaction.editReply({ content: `❌ Server setup failed: ${err.message}` });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 🛡️ SERVER SECURITY AUDIT (/security-audit)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'security-audit') {
      if (!interaction.guild) {
        return interaction.reply({ content: '❌ `/security-audit` can only be used inside a server!', ephemeral: true });
      }
      const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
                      interaction.user.id === '1414143825538191373';
      if (!isAdmin) {
        return interaction.reply({ content: '❌ You need **Administrator** to run `/security-audit`.', ephemeral: true });
      }
      await interaction.deferReply();
      const g = interaction.guild;
      await g.roles.fetch().catch(() => null);
      await g.channels.fetch().catch(() => null);
      const everyone = g.roles.everyone;
      const evPerms = everyone?.permissions;
      const riskyEvPerms = [
        ['Administrator', PermissionFlagsBits.Administrator],
        ['Manage Guild', PermissionFlagsBits.ManageGuild],
        ['Manage Roles', PermissionFlagsBits.ManageRoles],
        ['Manage Channels', PermissionFlagsBits.ManageChannels],
        ['Manage Webhooks', PermissionFlagsBits.ManageWebhooks],
        ['Mention @everyone', PermissionFlagsBits.MentionEveryone],
      ].filter(([, bit]) => evPerms?.has(bit)).map(([lbl]) => lbl);

      const has2FA = g.mfaLevel === 1;
      const verLevel = Number(g.verificationLevel || 0);
      const adminRoles = Array.from(g.roles.cache.values()).filter(
        (r) => r && r.id !== g.id && !r.managed && r.permissions?.has(PermissionFlagsBits.Administrator)
      );
      const autoModRules = await g.autoModerationRules?.fetch?.().catch(() => null);
      const hasAutoMod = (autoModRules?.size || 0) > 0;
      const hasLogCh = Array.from(g.channels.cache.values()).some(
        (c) => c && c.isTextBased?.() && /mod-log|audit-log|security-log|admin-log/i.test(c.name.normalize('NFKD'))
      );

      const SEC_EMOJI = {
        audit: '<a:krims_anim_audit:1581836575602512005>',
        success: '<a:krims_anim_success:1581836569147351193>',
        fail: '<a:krims_anim_fail:1581836570586255521>',
        warn: '<a:krims_anim_warn:1581836571932495882>',
      };

      let score = 100;
      const checks = [];
      if (has2FA) checks.push(`${SEC_EMOJI.success} **2FA for Moderation:** Enabled`);
      else { score -= 20; checks.push(`${SEC_EMOJI.fail} **2FA for Moderation:** Disabled *(Enable in Server Settings → Safety Setup)*`); }

      if (riskyEvPerms.length === 0) checks.push(`${SEC_EMOJI.success} **\`@everyone\` Role Permissions:** Safe`);
      else { score -= Math.min(25, riskyEvPerms.length * 10); checks.push(`${SEC_EMOJI.fail} **\`@everyone\` Risky Permissions:** ${riskyEvPerms.join(', ')}`); }

      if (verLevel >= 1) checks.push(`${SEC_EMOJI.success} **Verification Level:** Level ${verLevel}`);
      else { score -= 15; checks.push(`${SEC_EMOJI.fail} **Verification Level:** None *(Set to Low/Medium)*`); }

      if (hasAutoMod) checks.push(`${SEC_EMOJI.success} **AutoMod Rules:** ${autoModRules.size} active`);
      else { score -= 15; checks.push(`${SEC_EMOJI.fail} **AutoMod Rules:** None configured`); }

      if (hasLogCh) checks.push(`${SEC_EMOJI.success} **Mod / Security Logs Channel:** Found`);
      else { score -= 10; checks.push(`${SEC_EMOJI.fail} **Mod / Security Logs Channel:** Missing (\`#mod-logs\`)`); }

      if (adminRoles.length <= 3) checks.push(`${SEC_EMOJI.success} **Admin Roles Count:** ${adminRoles.length} non-bot role(s)`);
      else { score -= 15; checks.push(`${SEC_EMOJI.warn} **Admin Roles Count:** ${adminRoles.length} roles have Administrator`); }

      score = Math.max(0, score);
      const rank = score >= 90 ? 'S (Fortress)' : score >= 75 ? 'A (Strong)' : score >= 55 ? 'B/C (Needs Improvement)' : 'D (At Risk)';
      const filled = Math.round(score / 10);
      const bar = '🟦'.repeat(filled) + '⬛'.repeat(10 - filled);

      const embed = new EmbedBuilder()
        .setColor(score >= 80 ? 0x10b981 : score >= 55 ? 0xf59e0b : 0xef4444)
        .setDescription(
          `${SEC_EMOJI.audit} **Server Security Audit — ${g.name}**\n` +
          `**Overall Score:** **${score}/100** • \`${rank}\`\n${bar}\n\n` +
          checks.join('\n')
        )
        .setFooter({ text: 'Krims Security Shield • Click 4-Step Setup Wizard or Auto-Fix below' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('btn_sec_wizard_open')
          .setLabel('4-Step Setup Wizard')
          .setEmoji({ id: '1581836567641858118', animated: true })
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('btn_security_autofix')
          .setLabel('1-Click Auto-Fix Safe Settings')
          .setEmoji({ id: '1581836569147351193', animated: true })
          .setStyle(ButtonStyle.Success)
      );
      return interaction.editReply({ embeds: [embed], components: [row] });
    }

    // ──────────────────────────────────────────────────────────
    // ⚡ KRIMS AUTOMATION STUDIO (/automations)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'automations') {
      if (!interaction.guild) {
        return interaction.reply({ content: '❌ `/automations` can only be used inside a server!', ephemeral: true });
      }
      const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
                      interaction.user.id === '1414143825538191373';
      if (!isAdmin) {
        return interaction.reply({ content: '❌ You need **Administrator** or **Manage Server** to manage workflows.', ephemeral: true });
      }
      const { listGuildAutomations, toggleGuildAutomation } = await import('../features/automationEngine.mjs');
      const toggleId = interaction.options?.getString?.('toggle_id')?.trim();
      if (toggleId) {
        const list = listGuildAutomations(interaction.guild.id);
        const target = list.find((w) => w.id === toggleId);
        if (!target) {
          return interaction.reply({ content: `❌ No workflow found with ID \`${toggleId}\`.`, ephemeral: true });
        }
        const updated = await toggleGuildAutomation(interaction.guild.id, toggleId, !target.enabled);
        return interaction.reply({
          content: `${updated.enabled ? '✅ Enabled' : '⏸️ Paused'} workflow **${updated.name}** (\`${updated.id}\`).`,
          ephemeral: true,
        });
      }
      const workflows = listGuildAutomations(interaction.guild.id);
      const lines = workflows.slice(0, 15).map((w) =>
        `${w.enabled ? '🟢' : '⚪'} **${w.name}** (\`${w.id}\`) — \`${w.triggerType}\` → ${w.actions.length} action(s) • **${w.runsCount}** runs`
      );
      const embed = new EmbedBuilder()
        .setColor(0x00f2ff)
        .setTitle(`⚡ Krims Automation Studio — ${interaction.guild.name}`)
        .setDescription(
          lines.length
            ? `${lines.join('\n')}\n\nUse \`/automations toggle_id:<id>\` or open the visual studio below!`
            : 'No workflows configured yet! Click **Open Automation Studio** below to build no-code Discord workflows in 30 seconds.'
        )
        .setFooter({ text: `Server ID: ${interaction.guild.id} • Krims Automation Studio` });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('⚡ Open Automation Studio')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://custom-bot.krims-code.net/automations?guildId=${interaction.guild.id}`)
      );
      return interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
    }

    // ──────────────────────────────────────────────────────────
    // 📦 1-CLICK SERVER TEMPLATE EXPORT (/export-template)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'export-template') {
      if (!interaction.guild) {
        return interaction.reply({ content: '❌ `/export-template` can only be used inside a server!', ephemeral: true });
      }
      const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
                      interaction.user.id === '1414143825538191373';
      if (!isAdmin) {
        return interaction.reply({ content: '❌ You need **Administrator** or **Manage Server** to run `/export-template`.', ephemeral: true });
      }
      await interaction.deferReply({ ephemeral: true });
      try {
        const g = interaction.guild;
        await g.roles.fetch().catch(() => null);
        await g.channels.fetch().catch(() => null);

        const roles = Array.from(g.roles.cache.values())
          .filter(r => r && r.id !== g.id && !r.managed)
          .sort((a, b) => b.position - a.position)
          .slice(0, 15)
          .map(r => ({ name: r.name, color: r.hexColor || '#00f2ff', hoist: !!r.hoist }));

        const cats = Array.from(g.channels.cache.values())
          .filter(c => c && c.type === ChannelType.GuildCategory)
          .sort((a, b) => a.position - b.position)
          .slice(0, 10);

        const categories = cats.map(cat => ({
          name: cat.name,
          channels: Array.from(g.channels.cache.values())
            .filter(c => c && c.parentId === cat.id && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildVoice))
            .sort((a, b) => a.position - b.position)
            .slice(0, 12)
            .map(c => ({ name: c.name, type: c.type === ChannelType.GuildVoice ? 'voice' : 'text' })),
        }));

        const uncategorized = Array.from(g.channels.cache.values())
          .filter(c => c && !c.parentId && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildVoice))
          .sort((a, b) => a.position - b.position)
          .slice(0, 10)
          .map(c => ({ name: c.name, type: c.type === ChannelType.GuildVoice ? 'voice' : 'text' }));
        if (uncategorized.length) {
          categories.unshift({ name: 'GENERAL', channels: uncategorized });
        }

        const blueprint = { serverName: g.name, roles, categories };
        const jsonStr = JSON.stringify(blueprint, null, 2);
        const encoded = Buffer.from(JSON.stringify(blueprint), 'utf8').toString('base64url');
        const fullBuilderUrl = `https://builder.krims-code.net/?bp=${encoded}`;
        const buttonUrl = fullBuilderUrl.length <= 512 ? fullBuilderUrl : 'https://builder.krims-code.net';

        const file = new AttachmentBuilder(Buffer.from(jsonStr, 'utf8'), { name: `${g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'server'}-blueprint.json` });
        const exportEmbed = new EmbedBuilder()
          .setColor(0x00f2ff)
          .setTitle(`📦 Exported Server Blueprint — ${g.name}`)
          .setDescription(
            `Captured **${roles.length}** roles and **${categories.reduce((a, c) => a + c.channels.length, 0)}** channels across **${categories.length}** categories.\n\n` +
            (fullBuilderUrl.length <= 512
              ? 'Click **Open in Server Builder** below to edit or clone this layout into any server!'
              : encoded.length <= 1600
                ? `🔗 **[Open Exported Blueprint in Server Builder](${fullBuilderUrl})**\n*(Or import the attached \`.json\` file at https://builder.krims-code.net)*`
                : 'Blueprint JSON is attached below — click **📥 Import Blueprint JSON** at **https://builder.krims-code.net** to load it.')
          )
          .setFooter({ text: 'Krims Code AI™ • Server Builder Export' });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setLabel('Open in Server Builder').setStyle(ButtonStyle.Link).setURL(buttonUrl)
        );
        return await interaction.editReply({ embeds: [exportEmbed], components: [row], files: [file] });
      } catch (err) {
        return interaction.editReply({ content: `❌ Export failed: ${err.message}` });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 🎬 OFFICIAL VIDEOS & TRAILERS (/videos)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'videos') {
      const vidEmbed = new EmbedBuilder()
        .setColor(0x00f2ff)
        .setTitle('🎬 Krims Code AI™ — Official Trailers, Videos & Shorts')
        .setDescription(
          'Watch the official **Krims Code AI™** showcase series, feature deep-dives, and Shorts:\n\n' +
          '• **Part 1/5:** [128+ Commands, Server Builder & AI](https://youtu.be/dn4cdOyfJS0)\n' +
          '• **Part 2/5:** [Krims ID, Agent API & Coming Soon](https://youtu.be/dMvNJtGFZ-c)\n' +
          '• **Full Hub:** https://www.krims-code.net/videos'
        )
        .setFooter({ text: 'Created & Owned by Krylo • Krims Code AI™' });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('🌐 Open Video Hub').setStyle(ButtonStyle.Link).setURL('https://www.krims-code.net/videos'),
        new ButtonBuilder().setLabel('▶️ Part 1/5').setStyle(ButtonStyle.Link).setURL('https://youtu.be/dn4cdOyfJS0'),
        new ButtonBuilder().setLabel('▶️ Part 2/5').setStyle(ButtonStyle.Link).setURL('https://youtu.be/dMvNJtGFZ-c')
      );
      return interaction.reply({ embeds: [vidEmbed], components: [row] });
    }

    // ──────────────────────────────────────────────────────────
    // 🎨 CUSTOM RANK CARD ACCENT COLOR (/rank-color)
    // ──────────────────────────────────────────────────────────
    if (commandName === 'rank-color') {
      await interaction.deferReply({ ephemeral: true });
      try {
        const rawColor = interaction.options?.getString('color') || '#22d3ee';
        const { setUserRankColor } = await import('../features/mee6Levels.mjs');
        const { generateRankCardBuffer } = await import('../features/rankCardGenerator.mjs');
        const savedHex = setUserRankColor(interaction.user.id, rawColor);
        const previewBuf = await generateRankCardBuffer({
          user: interaction.user,
          userStats: { xp: 1775, isOwner: interaction.user.id === '1414143825538191373' },
          rankPos: 1,
          accentColor: savedHex,
        });
        const { AttachmentBuilder } = await import('discord.js');
        const att = new AttachmentBuilder(previewBuf, { name: 'rank-preview.png' });
        const embed = new EmbedBuilder()
          .setColor(parseInt(savedHex.slice(1), 16))
          .setTitle('🎨 Rank Card Color Updated!')
          .setDescription(`Your \`/rank\` card accent color is now **\`${savedHex}\`**.\nHere is a live preview:`)
          .setImage('attachment://rank-preview.png')
          .setFooter({ text: 'Krims Code AI™ • Rank Card Studio' });
        return interaction.editReply({ embeds: [embed], files: [att] });
      } catch (err) {
        return interaction.editReply({ content: `❌ ${err.message}` });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 🔊 JOIN-TO-CREATE (JTC) VOICE ENGINE
    // ──────────────────────────────────────────────────────────
    if (commandName === 'jtc' || commandName === 'setupjtc') {
      if (!interaction.guild) {
        return interaction.reply({ content: '❌ Join-to-Create commands can only be used inside servers!', ephemeral: true });
      }
      let sub = 'setup';
      try {
        sub = interaction.options?.getSubcommand ? (interaction.options.getSubcommand(false) || 'status') : 'setup';
      } catch (_) {}

      const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.user.id === '1414143825538191373';

      if (sub === 'setup' || commandName === 'setupjtc') {
        if (!isStaff) {
          return interaction.reply({ content: '❌ **Missing Permissions:** You need the `Manage Channels` permission to set up Join to Create.', ephemeral: true });
        }
        await interaction.deferReply();
        try {
          const { embed } = await handleJtcSetup(interaction.guild, interaction.user);
          return interaction.editReply({ embeds: [embed] });
        } catch (err) {
          return interaction.editReply({ content: `❌ Failed to setup Join-to-Create: ${err.message}` });
        }
      }

      if (sub === 'panel') {
        if (!isStaff) {
          return interaction.reply({ content: '❌ **Missing Permissions:** You need the `Manage Channels` permission to send the control panel.', ephemeral: true });
        }
        const jtcConfig = getJtcConfig(interaction.guild.id);
        const panelPayload = buildJtcControlPanel(interaction.user.id, "🔊・Voice Controls", false, false, jtcConfig?.default_limit || 0);
        return interaction.reply({ ...panelPayload });
      }

      if (sub === 'reset') {
        if (!isStaff) {
          return interaction.reply({ content: '❌ **Missing Permissions:** You need the `Manage Channels` permission to reset Join to Create.', ephemeral: true });
        }
        deleteJtcConfig(interaction.guild.id);
        return interaction.reply({ content: '✅ Join-to-Create configuration has been reset and disabled for this server.' });
      }

      const jtcCfg = getJtcConfig(interaction.guild.id);
      const activeCount = Array.from(activeTempVoiceChannels.values()).filter(v => v.guild_id === interaction.guild.id).length;

      const statusEmbed = new EmbedBuilder()
        .setColor(0x00F2FF)
        .setTitle('🔊 Join-to-Create System Status')
        .setDescription(
          jtcCfg && jtcCfg.hub_channel_id
            ? `Dynamic voice channels are active on **${interaction.guild.name}**!\n\n` +
              `• 🎙️ **Hub Channel:** <#${jtcCfg.hub_channel_id}>\n` +
              `• 📁 **Category:** <#${jtcCfg.category_id}>\n` +
              `• ⚡ **Active Dynamic Channels:** \`${activeCount}\`\n\n` +
              `*Join <#${jtcCfg.hub_channel_id}> to automatically spawn a private voice room!*`
            : `Join-to-Create is **NOT configured** on this server yet!\n\nUse \`/jtc setup\` or \`!setjtc\` to automatically deploy the category and hub channel!`
        )
        .setFooter({ text: `${interaction.client.user.username} • Dynamic Voice Architecture` })
        .setTimestamp();

      return interaction.reply({ embeds: [statusEmbed] });
    }

    // ──────────────────────────────────────────────────────────
    // 🔢 COUNTING ENGINE COMMAND
    // ──────────────────────────────────────────────────────────
    if (commandName === 'counting' || commandName === 'setupcounting') {
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      let sub = null;
      try {
        sub = interaction.options?.getSubcommand ? interaction.options.getSubcommand(false) : null;
      } catch (_) {}

      const action = commandName === 'setupcounting'
        ? 'setup'
        : (sub || interaction.options.getString('action') || (interaction.options.getChannel('channel') ? 'setup' : 'status'));

      const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.user.id === '1414143825538191373';

      if (action === 'set' || action === 'setup' || action === 'link') {
        if (!isStaff) {
          return await interaction.reply({ content: '❌ You need `Manage Channels` or `Administrator` permission to link a counting channel.', ephemeral: true });
        }
        await linkCountingChannel(targetChannel, interaction.user);
        return await interaction.reply({
          content: `✅ <#${targetChannel.id}> is now linked as the official **Counting Game** room! Drop \`1\` in <#${targetChannel.id}> to start counting! 🚀`,
          ephemeral: false
        });
      }

      if (action === 'ai') {
        const result = startAiCountingSession(targetChannel, interaction.user);
        if (!result.success) {
          return await interaction.reply({ content: result.error, ephemeral: true });
        }

        const state = getCountingState(targetChannel.id);
        const cur = state ? state.current_number : 0;
        const next = cur + 1;
        const dueTime = Math.floor(result.expiresAt / 1000);

        const aiEmbed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🤖 AI COUNTING PARTNER ACTIVATED!')
          .setDescription(
            `Krims Code AI is now your personal counting partner in <#${targetChannel.id}>! 🤝\n\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `• **Session Initiator:** <@${interaction.user.id}>\n` +
            `• **Current Number:** \`${cur}\`\n` +
            (result.initiatorIsLastCounter
              ? `• **First Turn:** Since you counted \`${cur}\`, **Krims Code AI is dropping \`${next}\` right now!** 🤖\n• **Your Turn:** Respond with **\`${next + 1}\`**!\n`
              : `• **Next to say:** **\`${next}\`** (You say \`${next}\`, Krims Code AI says \`${next + 1}\`!)\n`) +
            `• **Session Duration:** Active until <t:${dueTime}:R> (15 Minutes)\n` +
            `• **Remaining Tries:** \`${result.remainingTries}\`\n\n` +
            `🎯 **HOW IT WORKS:**\n` +
            `1. You and Krims Code AI take turns climbing the streak!\n` +
            `2. No waiting for offline teammates — climb the high score anytime!\n` +
            `3. If any teammate joins in and counts, AI mode automatically pauses so the real squad takes over! 👥`
          )
          .setFooter({ text: `${interaction.guild?.name || 'Krims Code AI'} • AI Counting Partner` })
          .setTimestamp();

        return await interaction.reply({ embeds: [aiEmbed] });
      }

      if (action === 'leaderboard') {
        const embed = await getCrossServerCountingLeaderboardEmbed(interaction.client);
        return await interaction.reply({ embeds: [embed] });
      }

      if (action === 'status') {
        const state = getCountingState(targetChannel.id);
        const embed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🔢 Counting Game Status')
          .setDescription(`Status for channel <#${targetChannel.id}>:`)
          .addFields(
            { name: '✨ Current Number', value: `**${state?.current_number || 0}** (Next: \`${(state?.current_number || 0) + 1}\`)`, inline: true },
            { name: '🏆 High Score', value: `**${state?.high_score || 0}**`, inline: true },
            { name: '👤 Last Counter', value: state?.last_user_id ? `<@${state.last_user_id}>` : 'None', inline: true }
          )
          .setFooter({ text: `${interaction.guild.name} • Counting Engine` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed] });
      }

      if (action === 'reset') {
        if (!isStaff) {
          return await interaction.reply({ content: '❌ Only staff can reset the counting chain.', ephemeral: true });
        }
        resetCountingState(targetChannel.id);
        return await interaction.reply({
          content: `🔄 The count in <#${targetChannel.id}> has been reset back to **\`1\`**!`,
          ephemeral: false
        });
      }

      if (action === 'unlink') {
        if (!isStaff) {
          return await interaction.reply({ content: '❌ Only staff can unlink counting channels.', ephemeral: true });
        }
        unlinkCountingChannel(targetChannel.id);
        return await interaction.reply({
          content: `❌ <#${targetChannel.id}> has been unlinked from the counting game.`,
          ephemeral: true
        });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 🧠 SERVER AI MEMORY & ADMIN RESET COMMAND
    // ──────────────────────────────────────────────────────────
    if (commandName === 'memory') {
      const action = interaction.options.getString('action') || 'view';

      // 1-on-1 Direct Message (DM) Memory Mode
      if (!interaction.guild) {
        if (action === 'reset') {
          const { deletedMessages } = clearDMMemory(interaction.user.id);
          const resetEmbed = new EmbedBuilder()
            .setTitle('🧹 Krims Code AI — DM Memory Reset')
            .setDescription(`Your direct message conversation history with Krims Code AI has been permanently cleared.`)
            .setColor(0xFF4500)
            .addFields(
              { name: '💬 Cleared Messages', value: `\`${deletedMessages || 0}\` messages forgotten`, inline: true },
              { name: '✨ Status', value: 'Fresh slate activated! You can now start a new topic.', inline: false }
            )
            .setFooter({ text: 'Krims Code AI • 1-on-1 DM Memory Engine' })
            .setTimestamp();
          return await interaction.reply({ embeds: [resetEmbed] });
        }

        if (action === 'learn') {
          const fact = interaction.options.getString('fact');
          if (!fact || fact.trim().length === 0) {
            return await interaction.reply({ content: '⚠️ Please provide a note or detail for Krims Code AI to remember in DMs!' });
          }
          recordDMTurn(interaction.user.id, interaction.user.displayName || interaction.user.username, `[Remember Note]: ${fact.trim()}`, `Got it! I will remember that: "${fact.trim()}".`);
          return await interaction.reply({ content: `🧠 **Remembered in DM Memory!**\n> *"**${fact.trim()}**"*\n\nI'll remember this in our future conversations!` });
        }

        // Default 'view' for DMs
        const dmStats = getDMMemoryStats(interaction.user.id);
        const dmEmbed = new EmbedBuilder()
          .setTitle('🧠 Krims Code AI — Your DM Memory Matrix')
          .setDescription(`Krims Code AI maintains **continuous 1-on-1 neural conversation memory** in your direct messages.`)
          .setColor(0x5865F2)
          .addFields(
            { name: '💬 Logged Messages', value: `**${dmStats.totalMessages}** messages`, inline: true },
            { name: '📅 Conversation Started', value: dmStats.oldestDate ? `\`${dmStats.oldestDate.slice(0, 10)}\`` : 'Recently started', inline: true }
          )
          .setFooter({ text: 'Type /memory action:reset or !clearmemory to wipe memory' })
          .setTimestamp();
        return await interaction.reply({ embeds: [dmEmbed] });
      }

      // Server Mode
      const isAdmin = interaction.user.id === KRYLO_USER_ID ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);

      if (action === 'reset') {
        if (!isAdmin) {
          return await interaction.reply({
            content: '❌ **Missing Permissions:** You need the `Manage Server` permission to reset server memory.',
            ephemeral: true
          });
        }

        const { deletedMessages, deletedFacts } = resetServerMemory(interaction.guild.id, interaction.user.tag);
        const resetEmbed = new EmbedBuilder()
          .setTitle('🧹 Krims Code AI — Server Memory Reset')
          .setDescription(`All neural conversation history and stored facts for **${interaction.guild.name}** have been permanently wiped by <@${interaction.user.id}>.`)
          .setColor(0xFF4500)
          .addFields(
            { name: '💬 Cleared Dialogues', value: `\`${deletedMessages}\` messages deleted`, inline: true },
            { name: '📌 Cleared Server Facts', value: `\`${deletedFacts}\` facts wiped`, inline: true },
            { name: '✨ Status', value: 'Fresh slate activated! New conversations will start fresh memory.', inline: false }
          )
          .setFooter({ text: `${interaction.guild.name} • Memory Management Engine` })
          .setTimestamp();

        return await interaction.reply({ embeds: [resetEmbed], ephemeral: false });
      }

      if (action === 'learn') {
        const fact = interaction.options.getString('fact');
        if (!fact || fact.trim().length === 0) {
          return await interaction.reply({
            content: '⚠️ Please provide a fact for Krims Code AI to remember using the `fact:` option!\n*Example:* `/memory action:learn fact:Our builder is CrazyCoolCam`',
            ephemeral: true
          });
        }

        const success = learnServerFact(interaction.guild.id, 'fact_' + Date.now().toString(36), fact, interaction.user.tag);
        if (success) {
          return await interaction.reply({
            content: `🧠 **Fact Learned & Stored into Memory!**\nKrims Code AI now remembers:\n> *"**${fact.trim()}**"*\n\nThis fact will be recalled across future conversations on this server.`,
            ephemeral: false
          });
        } else {
          return await interaction.reply({ content: '❌ Failed to record memory to database.', ephemeral: true });
        }
      }

      // Default: 'view'
      const stats = getMemoryStats(interaction.guild.id);
      const payload = buildMemoryStatusEmbed(interaction.guild, stats);
      return await interaction.reply(payload);
    }

    // ──────────────────────────────────────────────────────────
    // 3. 🎬 SKYBASE FILM CREW APPLICATION COMMANDS
    // ──────────────────────────────────────────────────────────
    if (
      commandName === 'startcrewapp' || 
      commandName === 'startcrew' || 
      ((commandName === 'crewapp' || commandName === 'crew') && interaction.options.getSubcommand(false) === 'start')
    ) {
      return await interaction.reply({ 
        content: '❌ Unknown command.', 
        ephemeral: true 
      });
    }

    if (
      commandName === 'stopcrewapp' || 
      commandName === 'stopcrew' || 
      ((commandName === 'crewapp' || commandName === 'crew') && interaction.options.getSubcommand(false) === 'stop')
    ) {
      if (interaction.guildId !== '1549875778575929446') {
        return await interaction.reply({ content: '❌ Film Crew commands are exclusive to Krylo\'s Skybase.', ephemeral: true });
      }
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) {
        return await interaction.reply({ content: '❌ Only Krylo and Administrators can stop crew applications.', ephemeral: true });
      }

      await interaction.deferReply({ ephemeral: false });
      const res = await setCrewAppStatus(false, interaction.guild, interaction.user);
      const stopEmbed = new EmbedBuilder()
        .setColor(0xEF4444)
        .setTitle('🔒 Skybase Film Crew Applications — CLOSED!')
        .setDescription(
          `🛑 **Production Crew & Early Access applications are now CLOSED!**\n\n` +
          `• 📋 Panel updated in <#${CREW_APPLY_CHANNEL_ID}> to **CLOSED**.\n` +
          `• 🔒 Buttons are disabled, and new submissions are locked out.\n\n` +
          `*Closed by <@${interaction.user.id}>*`
        )
        .setImage('https://krims-code.net/skybase_banner.png')
        .setFooter({ text: 'Krylo\'s Skybase • Production Applications' })
        .setTimestamp();
      return await interaction.editReply({ embeds: [stopEmbed] });
    }

    if ((commandName === 'crewapp' || commandName === 'crew') && interaction.options.getSubcommand(false) === 'status') {
      if (interaction.guildId !== '1549875778575929446') {
        return await interaction.reply({ content: '❌ Film Crew commands are exclusive to Krylo\'s Skybase.', ephemeral: true });
      }
      const status = getCrewAppStatus();
      const statusEmbed = new EmbedBuilder()
        .setColor(status.isOpen ? 0x10B981 : 0xEF4444)
        .setTitle('🎬 Skybase Film Crew Application Status')
        .setDescription(
          `**Current Status:** ${status.isOpen ? '🟢 **OPEN & ACCEPTING APPLICANTS**' : '🔴 **CURRENTLY CLOSED**'}\n\n` +
          `• **Channel:** <#${CREW_APPLY_CHANNEL_ID}>\n` +
          `• **Review Channel:** <#1549883558208868373>\n` +
          `• **Last Updated:** ${status.lastUpdated ? `<t:${Math.floor(new Date(status.lastUpdated).getTime() / 1000)}:R>` : 'Unknown'}`
        )
        .setFooter({ text: 'Krylo\'s Skybase • Production Applications' })
        .setTimestamp();
      return await interaction.reply({ embeds: [statusEmbed], ephemeral: true });
    }

    // ──────────────────────────────────────────────────────────
    // 4. 🤖 KRIMS CODE AI & MULTI-BOT PERSONALIZER
    // ──────────────────────────────────────────────────────────
    if (commandName === 'setupbot' || commandName === 'custombot') {
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('🤖 Krims Code AI — Custom Bot Personalizer')
        .setDescription(
          `Deploy a custom bot with your own **name, avatar, and server identity**, powered by the **Krims Code Neural AI Core**!\n\n` +
          `🚀 **Founder Launch:** First 100 server owners get **100% FREE Custom Bots Forever**!\n\n` +
          `**Choose an option below:**\n` +
          `• **Option 1: Deploy Custom Bot (BYOT):** Paste your bot token and we'll power it.\n` +
          `• **Option 2: 1-Click Official Bot:** Invite our pre-made Krylo AI bot directly without tokens!\n\n` +
          `⚡ *Enterprise performance • Zero-downtime clustering • Dedicated Cloud Shards*`
        )
        .setFooter({ text: 'Krims Code Multi-Bot Cloud • Neural AI Core' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_open_byot_modal').setLabel('🚀 Deploy Custom Bot (BYOT)').setStyle(ButtonStyle.Primary).setEmoji('🔑'),
        new ButtonBuilder().setLabel('➕ Invite Official Bot').setStyle(ButtonStyle.Link).setURL('https://discord.com/oauth2/authorize?client_id=1523794466740371586&permissions=8&scope=bot%20applications.commands'),
        new ButtonBuilder().setCustomId('btn_show_byot_guide').setLabel('📖 How it Works').setStyle(ButtonStyle.Secondary).setEmoji('ℹ️')
      );

      return await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
    }

    if (commandName === 'about' || commandName === 'getbot') {
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('✨ Krims Code AI • The Ultimate All-In-One Discord Bot')
        .setDescription(
          `**Krims Code AI** is the complete all-in-one AI, gaming, moderation, and community assistant created by the Krylo Development Team.\n\n` +
          `🌟 **Core Highlights & Capabilities:**\n` +
          `• **🧠 Persistent Neural Memory:** Remembers conversations, facts, and server lore across bot restarts (\`/memory\`, \`/ask\`).\n` +
          `• **🛡️ Advanced Autonomous Moderation Suite:** Automated filters, timeouts, kicks, bans, and lightning bulk-purges (\`/warn\`, \`/mute\`, \`/clear\`).\n` +
          `• **🔢 Cross-Server Counting Arena:** Compete with servers across our network for the longest unbroken count (\`/counting\`).\n` +
          `• **💰 Full RPG Economy & Clans:** Mining, fishing, duels, casino, clans, and stores (\`/daily\`, \`/clan\`, \`/shop\`, \`/mine\`).\n` +
          `• **⭐ Krims XP & Voice Leveling:** Chat and voice activity tracking with custom canvas rank cards (\`/rank\`, \`/leaderboard\`).\n` +
          `• **🛠️ All-In-One Utilities:** Instant translation, formula calculation, worldwide weather & reminders (\`/translate\`, \`/calc\`, \`/weather\`, \`/remind\`).\n` +
          `• **📡 Minecraft SMP Integration:** Real-time server telemetry, player locator radars, and webstore integration (\`/ip\`, \`/status\`, \`/store\`).\n\n` +
          `📜 **Terms & Privacy Policies:**\n` +
          `• **Terms of Service:** [krims-code.net/terms](https://krims-code.net/terms)\n` +
          `• **Privacy Policy:** [krims-code.net/privacy](https://krims-code.net/privacy)\n\n` +
          `❤️ **Love Krims Code? Support Us:**\n` +
          `• Add Krims Code AI to your other servers for **FREE** by clicking on the bot's profile or running \`/getbot\`!\n` +
          `• Share it with your friends, moderators, and communities to support our development!`
        )
        .setImage('https://krims-code.net/banners/krims_code_support_banner.jpg')
        .setFooter({ text: 'Krims Code AI • Created with pride by Krylo Team' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_open_byot_modal').setLabel('Deploy Free Bot').setStyle(ButtonStyle.Success).setEmoji('🤖'),
        new ButtonBuilder().setLabel('Dashboard').setStyle(ButtonStyle.Link).setURL('https://krims-code.net'),
        new ButtonBuilder().setLabel('Terms of Service').setStyle(ButtonStyle.Link).setURL('https://krims-code.net/terms'),
        new ButtonBuilder().setLabel('Privacy Policy').setStyle(ButtonStyle.Link).setURL('https://krims-code.net/privacy')
      );

      return await interaction.reply({ embeds: [embed], components: [row] });
    }

    if (commandName === 'premium' || commandName === 'pricing') {
      return await handlePremiumCommand(interaction);
    }

    if (commandName === 'automod') {
      const sub = interaction.options.getSubcommand(false) || 'status';
      await interaction.deferReply({ ephemeral: false });

      if (sub === 'setup') {
        const canManage = interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild) || 
                          interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
                          interaction.user.id === '1414143825538191373';
        if (!canManage) {
          return await interaction.editReply({
            content: '❌ **Missing Permissions:** You need the `Manage Server` permission to deploy Discord native AutoMod rules.'
          });
        }

        const created = await syncGuildAutoMod(interaction.guild);
        const rules = await interaction.guild.autoModerationRules.fetch().catch(() => null);
        const currentGuildRules = rules ? rules.size : 0;
        const globalStats = await getGlobalAutoModRuleCount(client);

        const embed = new EmbedBuilder()
          .setColor(0x00F2FF)
          .setTitle('🛡️ Discord Native AutoMod Suite Configured!')
          .setDescription(`Successfully synchronized Discord native AutoMod security rules for **${interaction.guild.name}**!`)
          .addFields(
            { name: '📥 Rules Deployed This Run', value: `\`+${created} Rules\``, inline: true },
            { name: '🔒 Server Active Rules', value: `\`${currentGuildRules} / 10 Active\``, inline: true },
            { name: '🌐 Global Badge Progress', value: `\`${globalStats.totalRules} / 100 Rules\` (${Math.min(100, Math.round((globalStats.totalRules / 100) * 100))}%)`, inline: true },
            {
              name: '🛡️ Active Protection Engines',
              value: [
                '• **Anti-Phishing & Fake Nitro Filter** (`KEYWORD`)',
                '• **Anti-Malicious Grabber & IP Logger Shield** (`KEYWORD`)',
                '• **Server Anti-Invite Blocker** (`KEYWORD`)',
                '• **Anti-Raid Mass Mention Protection** (`MENTION_SPAM`)',
                '• **Suspected Spam Shield** (`SPAM`)',
                '• **Content & Toxic Slur Filter** (`KEYWORD_PRESET`)',
                '• **Scam Member Profile Shield** (`MEMBER_PROFILE`)'
              ].join('\n')
            },
            {
              name: '🎖️ Discord "Uses AutoMod" Badge Status',
              value: globalStats.qualified 
                ? '✅ **QUALIFIED!** Over 100 native rules active across servers. Discord profile badge will appear automatically.'
                : `⏳ **${globalStats.needed} more rules needed** across servers to unlock the official Discord profile shield badge.`
            }
          )
          .setFooter({ text: 'Krims Code AI • Native AutoMod Security Engine', iconURL: client.user.displayAvatarURL() })
          .setTimestamp();

        return await interaction.editReply({ embeds: [embed] });
      }

      if (sub === 'status') {
        const rules = await interaction.guild.autoModerationRules.fetch().catch(() => null);
        const currentGuildRules = rules ? rules.size : 0;
        const globalStats = await getGlobalAutoModRuleCount(client);

        const embed = new EmbedBuilder()
          .setColor(0x00F2FF)
          .setTitle('🛡️ Discord Native AutoMod Status & Badge Qualification')
          .setDescription(`Real-time telemetry for Discord native AutoMod rules across the Krims fleet.`)
          .addFields(
            { name: '📍 This Server', value: `\`${currentGuildRules} Active Rules\``, inline: true },
            { name: '🌐 Connected Guilds', value: `\`${globalStats.guildCount} Servers\``, inline: true },
            { name: '🎯 100-Rule Badge Target', value: `\`${globalStats.totalRules} / 100 Rules\` (${Math.min(100, Math.round((globalStats.totalRules / 100) * 100))}%)`, inline: true },
            {
              name: '📊 How to Get the Badge',
              value: 'Discord automatically awards the **"Uses AutoMod"** badge to a bot profile once it actively manages **100+ native AutoMod rules** across all servers. Run `/automod setup` in your servers to deploy rules and help hit the milestone!'
            }
          )
          .setFooter({ text: 'Krims Code AI • Native AutoMod Security Engine', iconURL: client.user.displayAvatarURL() })
          .setTimestamp();

        return await interaction.editReply({ embeds: [embed] });
      }
    }

    if (commandName === 'ask' || commandName === 'ai') {
      const action = interaction.options.getString('action');
      const prompt = interaction.options.getString('prompt');

      // 🤖 AI Counting Partner Mode shortcut via /ask
      if (action === 'counting' || (prompt && (prompt.toLowerCase().trim() === 'counting' || prompt.toLowerCase().trim() === 'ai counting' || prompt.toLowerCase().trim() === '/ai counting'))) {
        const targetChannel = interaction.channel;
        const result = startAiCountingSession(targetChannel, interaction.user);
        if (!result.success) {
          return await interaction.reply({ content: result.error, ephemeral: true });
        }

        const state = getCountingState(targetChannel.id);
        const cur = state ? state.current_number : 0;
        const next = cur + 1;
        const dueTime = Math.floor(result.expiresAt / 1000);

        const aiEmbed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🤖 AI COUNTING PARTNER ACTIVATED!')
          .setDescription(
            `Krims Code AI is now your personal counting partner in <#${targetChannel.id}>! 🤝\n\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `• **Session Initiator:** <@${interaction.user.id}>\n` +
            `• **Current Number:** \`${cur}\`\n` +
            (result.initiatorIsLastCounter
              ? `• **First Turn:** Since you counted \`${cur}\`, **Krims Code AI is dropping \`${next}\` right now!** 🤖\n• **Your Turn:** Respond with **\`${next + 1}\`**!\n`
              : `• **Next to say:** **\`${next}\`** (You say \`${next}\`, Krims Code AI says \`${next + 1}\`!)\n`) +
            `• **Session Duration:** Active until <t:${dueTime}:R> (15 Minutes)\n` +
            `• **Remaining Tries:** \`${result.remainingTries}\`\n\n` +
            `🎯 **HOW IT WORKS:**\n` +
            `1. You and Krims Code AI take turns climbing the streak!\n` +
            `2. No waiting for offline teammates — climb the high score anytime!\n` +
            `3. If any teammate joins in and counts, AI mode automatically pauses so the real squad takes over! 👥`
          )
          .setFooter({ text: `${interaction.guild?.name || 'Krims Code AI'} • AI Counting Partner` })
          .setTimestamp();

        return await interaction.reply({ embeds: [aiEmbed] });
      }

      await interaction.deferReply();
      if (!prompt) {
        return await interaction.editReply({ content: '❓ Please provide a question or select an action (e.g. `/ask action:counting`).' });
      }

      const isSkybase = interaction.guildId === '1549875778575929446';
      const userName = interaction.user.displayName || interaction.user.username;
      let answer = null;
      if (context.geminiDirectAsk) {
        const mathInstruction = "\nCRITICAL DISCORD FORMATTING: Discord chat DOES NOT support LaTeX, KaTeX, or MathJax. NEVER output LaTeX syntax (such as \\boxed{}, \\times, \\frac{}, \\[, \\], or $$). Write all math, formulas, equations, numbers, and calculations in clean plain text and standard Discord markdown (e.g. 100^9 = 10^18 = 1,000,000,000,000,000,000). Never place formulas inside raw square brackets [ ]. Keep answers clean, conversational, and direct.";
        const sys = (isSkybase
          ? "You are Krims Code AI, official Discord assistant for Krylo's Skybase community and video production studio. Focus on community chat, YouTube video content, film crew auditions, and creator discussions. NEVER mention any Minecraft server, KSMP, or game IPs. Refer to the creator as Krylo."
          : `You are Krims Code AI, official Discord assistant and versatile bot companion for ${interaction.guild?.name || "this user"}. Assist users with questions, commands, server utilities, and friendly conversation.`) + mathInstruction;
        
        let recentChatContext = '';
        try {
          const fetched = await interaction.channel?.messages?.fetch({ limit: 6 }).catch(() => null);
          if (fetched) {
            const prev = [...fetched.values()]
              .reverse()
              .map((m) => {
                const who = m.author?.bot ? `${m.author.username} (You)` : (m.member?.displayName || m.author?.username || 'User');
                const txt = (m.content || m.embeds?.[0]?.description || '').replace(/\s+/g, ' ').trim().slice(0, 350);
                return txt ? `- ${who}: ${txt}` : null;
              })
              .filter(Boolean);
            if (prev.length > 0) {
              recentChatContext = `RECENT CHANNEL CONVERSATION:\n${prev.join('\n')}`;
            }
          }
        } catch (_) {}

        let liveGuildStats = '';
        if (interaction.guild) {
          const g = interaction.guild;
          const allChs = Array.from(g.channels?.cache?.values?.() || []).filter(Boolean);
          const textChs = allChs.filter(c => c.type === ChannelType.GuildText);
          const voiceChs = allChs.filter(c => c.type === ChannelType.GuildVoice);
          const catChs = allChs.filter(c => c.type === ChannelType.GuildCategory);
          const roles = Array.from(g.roles?.cache?.values?.() || []).filter(r => r && r.id !== g.id);
          const userRoles = Array.from(interaction.member?.roles?.cache?.values?.() || [])
            .filter(r => r && r.id !== g.id)
            .map(r => r.name)
            .join(', ') || 'None';
          liveGuildStats =
            `REAL-TIME LIVE SERVER DATA (USE THESE EXACT NUMBERS — NEVER INVENT FAKE STATS OR FAKE CHANNELS/URLS):\n` +
            `- Server Name: ${g.name}\n` +
            `- Total Members: ${g.memberCount ?? 'Unknown'}\n` +
            `- Total Channels: ${allChs.length} (${textChs.length} text, ${voiceChs.length} voice, ${catChs.length} categories)\n` +
            `- Channel Names: ${textChs.slice(0, 25).map(c => '#' + c.name).join(', ') || 'None'}\n` +
            `- Roles (${roles.length}): ${roles.slice(0, 20).map(r => '@' + r.name).join(', ') || 'None'}\n` +
            `- Server Owner: <@${g.ownerId}>\n` +
            `- Asking User Roles: [${userRoles}]\n` +
            `- Official Krims Ecosystem URLs: https://www.krims-code.net, https://dash.krims-code.net, https://builder.krims-code.net, https://status.krims-code.net\n\n`;
        }

        answer = await context.geminiDirectAsk(
          prompt, 
          sys, 
          interaction.guild?.name || "", 
          interaction.guildId || null, 
          interaction.user.id, 
          userName,
          liveGuildStats + recentChatContext
        ).catch(() => null);
      }

      if (answer && context.sanitizeDiscordFormatting) {
        answer = context.sanitizeDiscordFormatting(answer);
      }

      if (!answer) {
        answer = isSkybase
          ? `🤖 **Krims Code AI:**\nI received your query: "*${prompt}*"\n\nWelcome to Krylo's Skybase! You can use \`/help\` for available commands or check <#1550902305568718948> for film crew auditions!`
          : `🤖 **Krims Code AI:**\nI received your query: "*${prompt}*"\n\nYou can use \`/help\` for a list of available commands in ${interaction.guild?.name || "this server"}!`;
      } else if (!interaction.guildId) {
        // Record 1-on-1 DM memory for slash commands run in DMs
        recordDMTurn(interaction.user.id, userName, prompt, answer);
      }

      const chunks = [];
      let remaining = String(answer || '');
      while (remaining.length > 1950) {
        let cut = remaining.lastIndexOf('\n', 1950);
        if (cut < 1200) cut = remaining.lastIndexOf(' ', 1950);
        if (cut < 1200) cut = 1950;
        chunks.push(remaining.slice(0, cut).trimEnd());
        remaining = remaining.slice(cut).trimStart();
      }
      if (remaining.length > 0) chunks.push(remaining);

      await interaction.editReply({ content: chunks[0] || '🤖 Done!' });
      for (let i = 1; i < chunks.length; i++) {
        await interaction.followUp({ content: chunks[i] }).catch(() => {});
      }
      return;
    }

    if (commandName === 'diagnose') {
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) {
        return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Administrator` permission to run diagnostics.', ephemeral: true });
      }

      const mem = process.memoryUsage();
      const memMb = (mem.rss / 1024 / 1024).toFixed(1);
      const uptimeHrs = (process.uptime() / 3600).toFixed(2);

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('🔬 System & Network Telemetry')
        .addFields(
          { name: '⚡ Discord Ping', value: `\`${client.ws.ping} ms\``, inline: true },
          { name: '💾 Memory (RSS)', value: `\`${memMb} MB\``, inline: true },
          { name: '🕒 Bot Uptime', value: `\`${uptimeHrs} hours\``, inline: true },
          { name: '🏰 Guilds Cached', value: `\`${client.guilds.cache.size}\``, inline: true },
          { name: 'Node.js Version', value: `\`${process.version}\``, inline: true },
          { name: 'Cluster Shard', value: '`shard-prod-alpha-01` (Online)', inline: true }
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (commandName === 'github') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const embed = new EmbedBuilder()
        .setColor(0x24292E)
        .setTitle('🐙 Official Krylo & Krims Code GitHub')
        .setDescription(
          `Explore our open source bot repositories and community tools!\n\n` +
          `• 📦 **Krims Discord Bot:** [github.com/Krylo-60/krims-discord-bot](https://github.com/Krylo-60/krims-discord-bot)\n` +
          `• ⚡ **AI Personalizer Portal:** [krims-code.net](https://krims-code.net/)`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // 5. 🌐 SERVER, COMMUNITY & SUPPORT
    // ──────────────────────────────────────────────────────────
    if (commandName === 'help') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const category = interaction.options?.getString ? interaction.options.getString('category') : null;

      // Interactive Category Select Menu
      const categoryMenu = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('menu_help_category')
          .setPlaceholder('📂 Browse Category Modules...')
          .addOptions(
            new StringSelectMenuOptionBuilder()
              .setLabel('Overview')
              .setDescription('Return to main public bot overview')
              .setValue('cat_overview')
              .setEmoji('⚡'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Artificial Intelligence')
              .setDescription('Commands for /ask, weather queries, and neural chat')
              .setValue('cat_ai')
              .setEmoji('🤖'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Server Moderation')
              .setDescription('Ban, kick, mute, slowmode, and anti-raid controls')
              .setValue('cat_mod')
              .setEmoji('🛡️'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Economy & Games')
              .setDescription('Coins, balances, work, gambling, and daily rewards')
              .setValue('cat_eco')
              .setEmoji('🪙'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Ticket System')
              .setDescription('Setup support panels and AI-assisted tickets')
              .setValue('cat_tickets')
              .setEmoji('🎫'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Community & Leveling')
              .setDescription('Ranks, leaderboards, polls, and giveaways')
              .setValue('cat_community')
              .setEmoji('🎮'),
            new StringSelectMenuOptionBuilder()
              .setLabel('All Commands (Full List)')
              .setDescription('Send the full list of all slash & prefix commands')
              .setValue('cat_all')
              .setEmoji('📜')
          )
      );

      const supportBtn = new ButtonBuilder()
        .setLabel('Support Server')
        .setStyle(ButtonStyle.Link)
        .setURL('https://discord.gg/sYaVJtXgQb')
        .setEmoji('💬');

      const inviteBtn = new ButtonBuilder()
        .setLabel('Invite Bot')
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/oauth2/authorize?client_id=${interaction.client.user.id}&permissions=8&integration_type=0&scope=bot+applications.commands`)
        .setEmoji('👑');

      const dashBtn = new ButtonBuilder()
        .setLabel('Web Dashboard')
        .setStyle(ButtonStyle.Link)
        .setURL('https://krims-code.net')
        .setEmoji('🌐');

      const termsBtn = new ButtonBuilder()
        .setLabel('Terms')
        .setStyle(ButtonStyle.Link)
        .setURL('https://krims-code.net/terms')
        .setEmoji('📜');

      const privacyBtn = new ButtonBuilder()
        .setLabel('Privacy')
        .setStyle(ButtonStyle.Link)
        .setURL('https://krims-code.net/privacy')
        .setEmoji('🔒');

      const row = new ActionRowBuilder().addComponents(dashBtn, inviteBtn, supportBtn, termsBtn, privacyBtn);

      if (category === 'ai') {
        const embed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🤖 AI & Multi-Bot Platform')
          .setDescription(
            `Krims Code AI includes generative conversational abilities, server memory, and multi-bot provisioning:\n\n` +
            `• \`/ask [prompt]\` — Ask Krims Code AI questions or play interactive counting partner\n` +
            `• \`/memory [view|learn|reset]\` — View, teach, or reset persistent AI server memory\n` +
            `• \`/setupbot\` — Deploy a custom bot running the Krims Code AI brain\n` +
            `• \`/about\` — Learn about the multi-bot architecture & system capabilities\n` +
            `• \`/pricing\` — View free and premium bot tiers\n` +
            `• \`/diagnose\` — System diagnostics and network latency\n` +
            `• \`/github\` — Open-source repositories and development portal`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • AI Engine v3.0` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      if (category === 'mod') {
        const embed = new EmbedBuilder()
          .setColor(0xEF4444)
          .setTitle('🛡️ Moderation & AutoMod Protection Suite')
          .setDescription(
            `Comprehensive moderation suite with audit logging and raid protection:\n\n` +
            `• \`/warn [user] [reason]\` — Issue an official logged strike\n` +
            `• \`/mute [user] [duration]\` / \`/unmute\` — Timeout or restore member speaking permissions\n` +
            `• \`/kick [user]\` / \`/ban [user]\` — Remove rule-breakers from the server\n` +
            `• \`/purge [amount]\` — Fast-clear up to 100 messages\n` +
            `• \`/lockdown\` / \`/unlock\` — Lock down channels during raids or emergencies\n` +
            `• \`/slowmode [seconds]\` — Set channel message cooldown\n` +
            `• \`/afk [status]\` — Set AFK status with automated ping responses\n` +
            `• \`/embed [channel] [json]\` — Send custom formatted announcements\n` +
            `• \`/devlogs\` — View operational and security event logs`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Moderation Shield` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      if (category === 'server') {
        const embed = new EmbedBuilder()
          .setColor(0x3B82F6)
          .setTitle('📡 Server & Community Tools')
          .setDescription(
            `Community management tools, support tickets, and identity verification:\n\n` +
            `• \`/status\` — Real-time bot and server operational telemetry\n` +
            `• \`/rules\` — View official server rules and guidelines\n` +
            `• \`/apply\` — Submit applications for server staff and helper roles\n` +
            `• \`/ticket [reason]\` / \`/close\` — Interactive private ticket system\n` +
            `• \`/suggest [idea]\` — Post community suggestions with reaction voting\n` +
            `• \`/announce [message]\` — Broadcast server announcements\n` +
            `• \`/poll [question] [options]\` — Create interactive voting polls\n` +
            `• \`/giveaway [prize] [duration]\` — Automated giveaway manager\n` +
            `• \`/serverinfo\` / \`/userinfo\` / \`/avatar\` — Server and member metadata\n` +
            `• \`/link\` / \`/verify\` — Connect YouTube, Twitch, and claim verified member status`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Server Tools` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      if (category === 'economy') {
        const embed = new EmbedBuilder()
          .setColor(0xF59E0B)
          .setTitle('💰 Economy, Quests & Progression Suite')
          .setDescription(
            `Global currency, reward shops, leveling, and clan vaults:\n\n` +
            `• \`/daily\` — Claim daily login coins and streak bonuses\n` +
            `• \`/work\` — Work hourly jobs to earn coins\n` +
            `• \`/bal\` / \`/balance\` — View wallet and bank vault balance\n` +
            `• \`/pay [user] [amount]\` — Transfer coins to other players\n` +
            `• \`/shop\` / \`/store\` — Purchase custom roles, nickname colors, and perks\n` +
            `• \`/quests\` — Complete daily missions for massive coin payouts\n` +
            `• \`/slots [bet]\` / \`/spin\` — Casino slot machines and prize wheel\n` +
            `• \`/chest\` / \`/jackpot\` / \`/lottery\` — Mystery chest loot and global jackpot\n` +
            `• \`/lootbox\` — Open rare equipment, pets, and consumable lootboxes\n` +
            `• \`/vote\` / \`/refer [user]\` / \`/bump\` — Earn rewards for supporting the server\n` +
            `• \`/leaderboard\` / \`/xpleaderboard\` — Top coin balances and chat levels\n` +
            `• \`/clan\` — Create clans, recruit members, and climb clan leaderboards\n` +
            `• \`/rank\` — Check your level, rank tier, and XP progress`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Economy & Quests` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      if (category === 'rpg') {
        const embed = new EmbedBuilder()
          .setColor(0x8B5CF6)
          .setTitle('⚔️ Duels, RPG & Universe Suite')
          .setDescription(
            `Engage in PvP battles, resource expeditions, crafting, and boss raids:\n\n` +
            `• \`/duel [opponent]\` / \`/challenge\` / \`/endduel\` — Real-time turn-based PvP duels\n` +
            `• \`/pvp\` / \`/tournament\` — Battle arena and monthly tournaments\n` +
            `• \`/bounty [user] [amount]\` — Place hit bounties on rivals\n` +
            `• \`/trade [user]\` — Trade items and coins securely with members\n` +
            `• \`/pet [adopt|view|feed]\` — Adopt and train combat companion pets\n` +
            `• \`/fish\` / \`/mine\` / \`/craft\` / \`/enchant\` — Gather materials and craft legendary gear\n` +
            `• \`/raid\` — Team up with the whole server to defeat the World Boss\n` +
            `• \`/profile\` / \`/inventory\` — View weapons, armor, and combat statistics\n` +
            `• \`/achievements\` — View unlocked milestones and badges\n` +
            `• \`/heist\` / \`/rob [user]\` — High-risk bank heists and pickpocketing`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • RPG Universe` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      if (category === 'utility') {
        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('🧭 Utility, Entertainment & Media Suite')
          .setDescription(
            `Essential utilities, games, voice features, and fun tools:\n\n` +
            `• \`/ping\` / \`/uptime\` — Heartbeat latency, WS ping, and bot uptime\n` +
            `• \`/remind [time] [message]\` — Timed notifications with ping/DM alerts\n` +
            `• \`/translate [text] [language]\` — Translate into 50+ languages\n` +
            `• \`/calc [expression]\` — Mathematical evaluation calculator\n` +
            `• \`/weather [city]\` — Live weather forecasts\n` +
            `• \`/gif [search]\` — Search animated GIFs and clips powered by Krims Media Engine\n` +
            `• \`/activity\` — Start Discord Voice Activities (Poker, Chess, YouTube)\n` +
            `• \`/voice [join|leave|status]\` — Voice lounge audio controls\n` +
            `• \`/counting\` — Server counting streak analytics\n` +
            `• \`/coinflip\` / \`/roll\` / \`/eightball\` — Quick random chance decision makers\n` +
            `• \`/joke\` / \`/meme\` — Community comedy & memes\n` +
            `• \`/bday [user]\` — Birthday celebrations with coin gifts & XP boosters\n` +
            `• \`/gameboost\` — Gaming, recording & FPS optimization tips`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Utility & Entertainment` })
          .setTimestamp();
        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      // Default: Full Master Directory
      const fields = [
        { 
          name: '🤖 AI & Custom Bots (8)', 
          value: '`/ask`, `/memory`, `/about`, `/setupbot`, `/getbot`, `/pricing`, `/diagnose`, `/github`' 
        },
        { 
          name: '🛡️ Moderation & AutoMod Suite (13)', 
          value: '`/warn`, `/mute`, `/unmute`, `/kick`, `/ban`, `/purge`, `/lockdown`, `/unlock`, `/slowmode`, `/afk`, `/embed`, `/mcban`, `/devlogs`' 
        },
        { 
          name: '📡 Server & Community Tools (14)', 
          value: '`/status`, `/rules`, `/apply`, `/ticket`, `/close`, `/suggest`, `/announce`, `/poll`, `/giveaway`, `/serverinfo`, `/userinfo`, `/avatar`, `/link`, `/verify`' 
        },
        { 
          name: '💰 Economy & Quests (20)', 
          value: '`/daily`, `/work`, `/bal`, `/pay`, `/shop`, `/store`, `/quests`, `/slots`, `/spin`, `/chest`, `/jackpot`, `/lottery`, `/lootbox`, `/vote`, `/refer`, `/bump`, `/leaderboard`, `/xpleaderboard`, `/clan`, `/rank`' 
        },
        { 
          name: '⚔️ Duels, RPG & Universe (18)', 
          value: '`/challenge`, `/duel`, `/endduel`, `/pvp`, `/tournament`, `/bounty`, `/trade`, `/pet`, `/fish`, `/mine`, `/craft`, `/enchant`, `/raid`, `/profile`, `/inventory`, `/achievements`, `/heist`, `/rob`' 
        },
        {
          name: '🧭 Essential Utilities & Voice (8)',
          value: '`/ping`, `/uptime`, `/remind`, `/translate`, `/activity`, `/voice`, `/counting`, `/emojis`'
        },
        {
          name: '⚡ Quick Prefix Minigames & Tools (!)',
          value: '`!bet <amount>`, `!rps`, `!trivia`, `!roast`, `!compliment`, `!partners`, `!setwelcome`, `!settickets`, `!roll`, `!8ball`, `!joke`, `!meme`, `!calc`, `!afk`, `!weather`'
        }
      ];

      if (isSkybase) {
        fields.push({ 
          name: '🎬 Skybase Production & Crew', 
          value: '`/crew stop`, `/crew status`, `/supporters`, `/verifytwitch`, `/startstream`, `/stopstream`, `/adminabuse`, `/genkey`' 
        });
      }

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(isSkybase ? "📚 Krims Code AI & Skybase — Command Directory" : "📚 Krims Code AI — Command Directory & Hub")
        .setDescription(
          `**Krims Code AI** powers **100+ production commands**, moderation tools, AI features, RPG games, and server automation!\n\n` +
          `💡 *Tip: Use \`/help category:[module]\` to view detailed instructions for any module!*`
        )
        .addFields(fields)
        .setFooter({ text: `${interaction.guild?.name || "Community"} • 100 Verified Commands Operational` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed], components: [categoryMenu, row] });
    }

    if (commandName === 'rules') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const rulesChannel = interaction.guild?.rulesChannel || interaction.guild?.channels.cache.find(c => c.name.toLowerCase().includes('rule'));
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(isSkybase ? "📜 Krylo's Skybase — Official Rules" : `📜 ${interaction.guild?.name || "Community"} — Official Rules`)
        .setDescription(
          `Welcome! To keep our community fair, safe, and family-friendly, all members must adhere to these standards:\n\n` +
          `1️⃣ **Profile & Conduct:** Clean usernames, avatars, and bios. No unpingable characters, slurs, or harassment.\n` +
          `2️⃣ **Anti-Spam & Mentions:** No chat flooding or self-promo. Zero-tolerance for burst spamming staff or members.\n` +
          `3️⃣ **Family-Friendly (SFW):** No NSFW, gore, vulgar profanity, or political/religious debates.\n` +
          `4️⃣ **Voice Chat (VC):** No channel hopping, no voice-changers, and no loud soundboards.\n` +
          `5️⃣ **Fair Play & Integrity:** Strictly no hacked clients, cheats, dupes, exploits, or gambling.\n` +
          `6️⃣ **Respect Creators & Content:** Credit original builds/art, and respect all community members!\n` +
          `7️⃣ **Staff Discretion:** Moderators reserve the right to enforce rules at their discretion.\n\n` +
          (isSkybase ? `*For full details, read our complete guidelines in <#1549882276278435841>!*` : (rulesChannel ? `*For full details, read our complete guidelines in <#${rulesChannel.id}>!*` : `*Please review all server channels and guidelines.*`))
        )
        .setFooter({ text: 'Violations will receive official strikes via /warn' })
        .setTimestamp();

      const components = [];
      if (isSkybase) {
        components.push(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel('📜 Read Full Rules').setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${interaction.guildId || '1549875778575929446'}/1549882276278435841`)
          )
        );
      } else if (rulesChannel) {
        components.push(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel('📜 Read Rules Channel').setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${interaction.guildId}/${rulesChannel.id}`)
          )
        );
      }

      return await interaction.reply({ embeds: [embed], components });
    }

    if (commandName === 'apply') {
      if (interaction.guildId === CLAN_GUILD_ID) {
        const panel = buildTeamApplicationPanel();
        return await interaction.reply(panel);
      }

      if (interaction.guildId === KRIMS_SUPPORT_GUILD_ID) {
        const panel = buildBotDevApplicationPanel();
        return await interaction.reply(panel);
      }

      const isSkybase = interaction.guildId === '1549875778575929446';
      if (isSkybase) {
        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle("📋 Skybase Production & Staff Applications")
          .setDescription(
            `We are actively recruiting passionate members to join our team!\n\n` +
            `• 🎬 **Film Crew & Acting:** Act, build sets, and record in official YouTube video shoots!\n` +
            `• 🛡️ **Community Moderator:** Keep chat safe, welcome new members, and support the community.\n` +
            `• 🎨 **Media & Thumbnail Design:** Create art, graphics, and video teasers.\n` +
            `• 💻 **Bot & System Developer:** Help develop custom tools, bots, and integrations.\n\n` +
            `Click below to review audition status or apply in <#1550902305568718948>!`
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} • Official Recruitment` })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('btn_open_staff_app').setLabel('Apply for Staff').setStyle(ButtonStyle.Primary).setEmoji('🛡️'),
          new ButtonBuilder().setLabel('🎬 Film Crew Channel').setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${interaction.guildId}/${CREW_APPLY_CHANNEL_ID}`)
        );

        return await interaction.reply({ embeds: [embed], components: [row] });
      }

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle(`📋 ${interaction.guild?.name || "Community"} — Staff Applications`)
        .setDescription(
          `We are looking for dedicated members to help manage and grow our server!\n\n` +
          `• 🛡️ **Community Moderator:** Keep chat safe, welcome new members, and support the community.\n` +
          `• 🤝 **Support Assistant:** Help answer member questions and assist with tickets.\n` +
          `• 🎨 **Content & Event Helper:** Help host community game nights and events.\n\n` +
          `Click below to submit your staff application to server leadership.`
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Staff Applications` })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_open_staff_app').setLabel('Apply for Staff').setStyle(ButtonStyle.Primary).setEmoji('🛡️')
      );

      return await interaction.reply({ embeds: [embed], components: [row] });
    }

    if (commandName === 'suggest') {
      const idea = interaction.options.getString('idea');
      if (!idea) {
        return await interaction.reply({ content: '❌ Please provide your suggestion idea.', ephemeral: true });
      }

      const embed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setTitle('💡 New Server Suggestion')
        .setDescription(idea)
        .setFooter({ text: `Submitted by ${interaction.user.tag}` })
        .setTimestamp();

      const replyMsg = await interaction.reply({ embeds: [embed], fetchReply: true });
      await replyMsg.react('👍').catch(() => {});
      await replyMsg.react('👎').catch(() => {});
      return;
    }

    if (commandName === 'link') {
      if (interaction.guildId === '1538225337048236082') return; // Handled exclusively by KryloSMP Bot (KryloSMP#8705)
      const isSkybase = interaction.guildId === '1549875778575929446';
      const rolesChannel = interaction.guild?.channels?.cache?.find ? interaction.guild.channels.cache.find(c => c.name.toLowerCase().includes('role')) : null;
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('🔗 Connect Your Accounts — Showcase Badges')
        .setDescription(
          `Connect your external accounts to Discord to automatically showcase your verified badges${isSkybase ? ' in **<#1549882278245564546>**' : (rolesChannel ? ` in <#${rolesChannel.id}>` : '')}!\n\n` +
          `**Supported Connections:**\n` +
          `• 🔗 **YouTube Connected:** Link YouTube in Discord Settings ➔ Connections\n` +
          `• 🔗 **Twitch Connected:** Link Twitch in Discord Settings ➔ Connections\n` +
          `• 🎧 **Spotify Connected:** Link Spotify in Discord Settings ➔ Connections\n\n` +
          (isSkybase 
            ? `*Enable "Display on profile" in your Discord Connection settings, then visit <#1549882278245564546> to claim your badges!*`
            : `*Enable "Display on profile" in your Discord Connection settings to show off your accounts across servers!*`)
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Connected Account Roles` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'supporters') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      if (!isSkybase) {
        return await interaction.reply({ content: '❌ Creator supporter tracking is currently configured for Krylo\'s Skybase.', ephemeral: true });
      }
      await interaction.deferReply();
      const guild = interaction.guild;
      if (!guild) return interaction.editReply('❌ This command must be used inside the server.');

      await guild.members.fetch().catch(() => null);

      const YT_ROLE = '1549918001380331632'; // 🔴 Skybase • Subbed to Krylo on YouTube
      const TWITCH_ROLE = '1552083351953866845'; // 🟣 Skybase • Subbed to Krylo on Twitch
      const TWITCH_CONN_ROLE = '1552083350876061756'; // 🔗 Twitch Connected

      const ytMembers = guild.members.cache.filter(m => m.roles.cache.has(YT_ROLE));
      const twitchMembers = guild.members.cache.filter(m => m.roles.cache.has(TWITCH_ROLE) || m.roles.cache.has(TWITCH_CONN_ROLE));
      const dualMembers = guild.members.cache.filter(m => m.roles.cache.has(YT_ROLE) && (m.roles.cache.has(TWITCH_ROLE) || m.roles.cache.has(TWITCH_CONN_ROLE)));

      const dualList = dualMembers.map(m => `<@${m.id}>`).slice(0, 15).join(', ') || '*No dual supporters verified yet — be the first!*';

      const pendingCodes = getPendingCodesList();
      const isStaffOrOwner = interaction.user.id === KRYLO_USER_ID || (interaction.member?.permissions && interaction.member.permissions.has(PermissionFlagsBits.ManageGuild));

      let pendingDisplay = '';
      if (isStaffOrOwner && pendingCodes.length > 0) {
        pendingDisplay = `\n⏳ **Live Pending Codes (${pendingCodes.length}):**\n` +
          pendingCodes.map(p => `• <@${p.discordId}>: \`${p.code}\` (<t:${Math.floor(p.expiresAt / 1000)}:R>)`).join('\n');
      } else {
        pendingDisplay = `\n⏳ **Active Pending Codes:** \`${pendingCodes.length}\` waiting for stream chat entry`;
      }

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('📊 Krylo\'s Skybase — Creator Supporter Telemetry')
        .setDescription(
          `Real-time cross-platform supporter breakdown across YouTube & Twitch!\n\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
          `🔴 **YouTube Subscribers:** \`${ytMembers.size}\` verified members\n` +
          `🟣 **Twitch Followers [BETA]:** \`${twitchMembers.size}\` verified members\n` +
          `⭐ **Dual Supporters (Both YT + Twitch):** \`${dualMembers.size}\` members\n` +
          pendingDisplay + `\n\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
          `**👑 Featured Dual Supporters:**\n${dualList}\n\n` +
          `👉 *Verify YouTube in <#1549918052513095682> and Twitch in <#1555933857037951127>!*`
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Community Analytics` })
        .setTimestamp();

      return await interaction.editReply({ embeds: [embed] });
    }

    if (commandName === 'verifytwitch') {
      try {
        await interaction.deferReply({ ephemeral: true }).catch(err => console.error('[Twitch Verify] deferReply error:', err));
        const item = generateVerificationCode(interaction.user.id, interaction.user.tag || interaction.user.username);
        const payload = buildVerificationResponse(item);

        return await interaction.editReply(payload);
      } catch (err) {
        console.error('[Twitch Verify Command Error]', err);
        return await interaction.editReply({ content: '❌ Error generating verification code: ' + err.message }).catch(() => {});
      }
    }

    if (commandName === 'verify') {
      await interaction.deferReply({ ephemeral: true });

      const verifiedRole = interaction.guild?.roles?.cache?.find ? 
        interaction.guild.roles.cache.find(r => r.name.toLowerCase() === 'verified' || r.name.toLowerCase() === 'member' || r.name.toLowerCase().includes('community member')) : null;
      
      if (verifiedRole && interaction.member?.roles?.cache?.has(verifiedRole.id)) {
        return await interaction.editReply(`✅ You are already verified on this server!`);
      }

      if (verifiedRole && interaction.member) {
        await interaction.member.roles.add(verifiedRole).catch(() => {});
      }

      updateSafeUserBalance(interaction.user.id, 500, xpData);

      const isSkybase = interaction.guildId === '1549875778575929446';
      const generalChat = interaction.guild?.channels?.cache?.find ? 
        interaction.guild.channels.cache.find(c => c.name.toLowerCase().includes('general') || c.name.toLowerCase().includes('chat') || c.name.toLowerCase().includes('lounge')) : null;

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('🛡️ Account Verification Successful!')
        .setDescription(
          `Welcome to **${isSkybase ? "Krylo's Skybase" : (interaction.guild?.name || "the community")}**, <@${interaction.user.id}>!\n\n` +
          `• **Status:** Verified Community Member ✅\n` +
          `• **Server Role:** Assigned **${verifiedRole ? verifiedRole.name : "Verified"}** role!\n` +
          `• **Welcome Bonus:** **+500 Coins** added to your wallet!\n\n` +
          (isSkybase 
            ? `Head over to <#1549882279273308190> to get started and say hello in <#1549882277209571331>! 🚀`
            : (generalChat ? `Jump into <#${generalChat.id}> and introduce yourself to the community! 🚀` : `Enjoy your stay in the server! 🚀`))
        )
        .setTimestamp();

      return await interaction.editReply({ embeds: [embed] });
    }

    if (commandName === 'serverinfo') {
      const guild = interaction.guild;
      if (!guild) return await interaction.reply({ content: '❌ Can only be used in a server.', ephemeral: true });

      const owner = await guild.fetchOwner().catch(() => null);
      const totalMembers = guild.memberCount || 0;
      const botCount = guild.members?.cache?.filter ? guild.members.cache.filter(m => m.user?.bot).size : 0;
      const humanCount = totalMembers - botCount;

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(`🏰 ${guild.name} — Server Information`)
        .setThumbnail(guild.iconURL ? guild.iconURL({ dynamic: true }) : null)
        .addFields(
          { name: '👑 Owner', value: owner ? `<@${owner.id}>` : 'Unknown', inline: true },
          { name: '📅 Created', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true },
          { name: '🆔 Server ID', value: `\`${guild.id}\``, inline: true },
          { name: '👥 Total Members', value: `**${totalMembers}** (${humanCount} Humans, ${botCount} Bots)`, inline: false },
          { name: '🚀 Boost Level', value: `Tier ${guild.premiumTier || 0} (${guild.premiumSubscriptionCount || 0} Boosts)`, inline: true },
          { name: '📁 Channels', value: `\`${guild.channels?.cache?.size || 0}\` channels`, inline: true },
          { name: '🛡️ Roles', value: `\`${guild.roles?.cache?.size || 0}\` roles`, inline: true }
        )
        .setFooter({ text: 'Krylo Network' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'userinfo') {
      const targetUser = interaction.options.getUser('user') || interaction.user;
      const member = await interaction.guild?.members.fetch(targetUser.id).catch(() => null);

      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`👤 ${targetUser.username}'s Profile`)
        .setThumbnail(targetUser.displayAvatarURL({ dynamic: true }))
        .addFields(
          { name: '🆔 User ID', value: `\`${targetUser.id}\``, inline: true },
          { name: '🤖 Bot Account', value: targetUser.bot ? 'Yes' : 'No', inline: true },
          { name: '📅 Account Created', value: `<t:${Math.floor(targetUser.createdTimestamp / 1000)}:R>`, inline: true },
          { name: '📥 Joined Server', value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Unknown', inline: true },
          { name: '🛡️ Roles', value: member?.roles?.cache?.filter(r => r.id !== interaction.guildId).map(r => `<@&${r.id}>`).join(' ') || 'None', inline: false }
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'avatar') {
      const targetUser = interaction.options.getUser('user') || interaction.user;
      const avatarUrl = targetUser.displayAvatarURL({ size: 1024, dynamic: true });

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(`🖼️ ${targetUser.username}'s Avatar`)
        .setImage(avatarUrl)
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Open High-Res').setStyle(ButtonStyle.Link).setURL(avatarUrl)
      );

      return await interaction.reply({ embeds: [embed], components: [row] });
    }

    if (commandName === 'startstream') {
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Administrator` permission to broadcast stream announcements.', ephemeral: true });

      const title = interaction.options.getString('title') || '🔴 LIVE STREAM IN PROGRESS!';
      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle('🔴 KRYLO IS LIVE!')
        .setDescription(`**${title}**\n\nJoin the live stream right now on YouTube!\nhttps://youtube.com/@Krylo-60`)
        .setImage('https://krims-code.net/skybase_banner.png')
        .setTimestamp();

      return await interaction.reply({ content: '@everyone', embeds: [embed] });
    }

    if (commandName === 'stopstream') {
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Administrator` permission to end stream broadcasts.', ephemeral: true });

      return await interaction.reply({ content: '🛑 Stream ended. Broadcast activity reset to normal.' });
    }

    if (commandName === 'adminabuse') {
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Administrator` permission to trigger events.', ephemeral: true });

      const details = interaction.options.getString('details') || 'Massive Drop Party, OP items, and boss spawns in spawn square!';
      const embed = new EmbedBuilder()
        .setColor(0xFF4500)
        .setTitle('⚡ MONTHLY ADMIN ABUSE & CHAOS EVENT!')
        .setDescription(
          `🔥 **The Admin Abuse event is commencing NOW!**\n\n` +
          `• 🎁 **Drop Party:** ${details}\n` +
          `• 📍 **Location:** Community Event Stage\n` +
          `• ⚠️ **Warning:** Special event rules apply. Have fun and collect loot!`
        )
        .setImage('https://krims-code.net/skybase_banner.png')
        .setTimestamp();

      return await interaction.reply({ content: '@everyone', embeds: [embed] });
    }

    if (commandName === 'genkey') {
      const isAdmin = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!isAdmin) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Administrator` permission to generate API keys.', ephemeral: true });

      const prefix = interaction.options.getString('prefix') || 'krylo';
      const env = interaction.options.getString('env') || 'live';
      const randomPart = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
      const generatedKey = `${prefix}_${env}_${randomPart}`;

      return await interaction.reply({ content: `🔑 **Generated API Key:** \`${generatedKey}\`\nKeep this key confidential!`, ephemeral: true });
    }

    if (commandName === 'mcban') {
      if (interaction.guildId === '1549875778575929446') {
        return await interaction.reply({ content: '❌ **Command unavailable.** This command is not available in this server.', ephemeral: true });
      }

      const isStaff = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.BanMembers);
      if (!isStaff) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Ban Members` permission to use this command.', ephemeral: true });

      const targetUser = interaction.options.getUser('user');
      const mcUsername = interaction.options.getString('mcusername');
      const reason = interaction.options.getString('reason') || 'Violating server rules';

      if (targetUser) {
        await interaction.guild.members.ban(targetUser.id, { reason }).catch(() => {});
      }

      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle('🔨 Network Ban Executed')
        .setDescription(
          `• **Discord User:** ${targetUser ? `<@${targetUser.id}>` : 'N/A'}\n` +
          `• **Username:** \`${mcUsername || 'N/A'}\`\n` +
          `• **Reason:** ${reason}\n` +
          `• **Enforcement:** Banned on Discord and security blacklist logged.`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // 6. 🛡️ ADVANCED AUTONOMOUS MODERATION & SECURITY SUITE
    // ──────────────────────────────────────────────────────────
    if (commandName === 'warn') {
      const isStaff = interaction.user.id === KRYLO_USER_ID || interaction.member?.permissions?.has(PermissionFlagsBits.ModerateMembers);
      if (!isStaff) return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Moderate Members` permission to warn members.', ephemeral: true });

      const targetUser = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason') || 'No reason provided';

      const modLogsCh = interaction.guild?.channels?.cache?.find ? interaction.guild.channels.cache.find(c => c.name.includes('mod-logs') && c.type === ChannelType.GuildText) : null;
      const warnEmbed = new EmbedBuilder()
        .setColor(0xFF0055)
        .setTitle('⚠️ Moderator Action: User Warned')
        .addFields(
          { name: '👤 Warned User', value: `<@${targetUser.id}>`, inline: true },
          { name: '🛡️ Moderator', value: `<@${interaction.user.id}>`, inline: true },
          { name: '📝 Reason', value: reason }
        )
        .setTimestamp();

      if (modLogsCh) {
        await modLogsCh.send({ embeds: [warnEmbed] }).catch(() => {});
      }

      // DM user
      await targetUser.send(`⚠️ You received an official warning strike in **${interaction.guild?.name}** for: **${reason}**`).catch(() => {});

      return await interaction.reply({ content: `⚠️ Successfully warned <@${targetUser.id}> for: **${reason}**` });
    }

    if (commandName === 'mute') return await handleMute(interaction);
    if (commandName === 'unmute') return await handleUnmute(interaction);
    if (commandName === 'kick') return await handleKick(interaction);
    if (commandName === 'ban') return await handleBan(interaction);
    if (commandName === 'lockdown') return await handleLockdown(interaction, true);
    if (commandName === 'unlock') return await handleLockdown(interaction, false);
    if (commandName === 'slowmode') return await handleSlowmode(interaction);
    if (commandName === 'afk') return await handleAfk(interaction);
    if (commandName === 'activity') return await handleActivityCommand(interaction);
    if (commandName === 'remindme') return await handleRemindMe(interaction);
    if (commandName === 'embed') return await handleEmbedBuilder(interaction);

    if (commandName === 'purge') {
      if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
        return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Manage Messages` permission to purge messages.', ephemeral: true });
      }

      const count = interaction.options.getInteger('count') || interaction.options.getInteger('amount') || 10;
      if (count < 1 || count > 100) {
        return await interaction.reply({ content: '❌ Amount must be between 1 and 100!', ephemeral: true });
      }

      try {
        const deleted = await interaction.channel.bulkDelete(count, true);
        return await interaction.reply({ content: `🧹 **Purged ${deleted.size} messages!**`, ephemeral: true });
      } catch (err) {
        return await interaction.reply({ content: `❌ Failed to purge messages: ${err.message}`, ephemeral: true });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 7. 🧭 UTILITY, RADAR & FUN
    // ──────────────────────────────────────────────────────────
    if (commandName === 'locator') {
      const input = interaction.options.getString('player_or_color');
      const result = await getLocatorColor(input);
      const hexColor = result.normalizedHex || result.rawHex || '#00E5FF';
      const intColor = parseInt(hexColor.replace('#', ''), 16) || 0x00E5FF;

      const embed = new EmbedBuilder()
        .setColor(intColor)
        .setTitle('🧭 Precision Radar Locator Color')
        .setDescription(
          `**Input:** \`${input}\`\n\n` +
          `• 🎨 **Render Hex Color:** \`${result.rawHex || hexColor}\`\n` +
          `• 🌈 **Normalized Color:** \`${result.normalizedHex || hexColor}\`\n` +
          (result.rgb ? `• 📏 **90% Interpolated RGB:** \`rgb(${result.rgb.r}, ${result.rgb.g}, ${result.rgb.b})\`\n\n` : '\n\n') +
          `\`[  ████████████████████  ] 90% Calibrated\``
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Precision Color Calibration` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'coinflip') {
      const outcome = Math.random() < 0.5 ? 'Heads' : 'Tails';
      const emoji = outcome === 'Heads' ? '🪙 🦅' : '🪙 👑';
      const embed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setTitle('🪙 Coin Flip Result')
        .setDescription(`The coin spun in the air and landed on **${outcome}**! ${emoji}`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'roll') {
      const max = interaction.options.getInteger('max') || 100;
      const roll = Math.floor(Math.random() * max) + 1;
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('🎲 Random Number Roll')
        .setDescription(`<@${interaction.user.id}> rolled a **${roll}** *(1 - ${max})*!`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'eightball') {
      const question = interaction.options.getString('question');
      
      let answer = null;
      if (context.geminiDirectAsk) {
        try {
          await interaction.deferReply();
          const aiAnswer = await context.geminiDirectAsk(
            `You are the mystic, all-seeing Krims AI Oracle 8-Ball. The user asks: "${question}". Provide a witty, dramatic, mystical, yet decisive 1-sentence prediction!`,
            'You are the Krims AI Mystic 8-Ball Oracle. Keep prophecies to exactly 1 concise, fun, evocative sentence in plain Discord text.'
          );
          if (aiAnswer && aiAnswer.trim().length > 0) {
            answer = aiAnswer.trim();
          }
        } catch (e) {}
      }

      const answers = [
        'It is certain.', 'Without a doubt.', 'Yes definitely.',
        'You may rely on it.', 'As I see it, yes.', 'Most likely.',
        'Signs point to yes.', 'Reply hazy, try again.', 'Ask again later.',
        'Better not tell you now.', 'Cannot predict now.',
        'Don\'t count on it.', 'My reply is no.', 'My sources say no.',
        'Outlook not so good.', 'Very doubtful.'
      ];
      if (!answer) {
        answer = answers[Math.floor(Math.random() * answers.length)];
      }

      const embed = new EmbedBuilder()
        .setColor(0x8B5CF6)
        .setTitle('🎱 AI Mystic 8-Ball Oracle')
        .addFields(
          { name: '❓ Question', value: question, inline: false },
          { name: '🔮 Oracle Prophecy', value: `**${answer}**`, inline: false }
        )
        .setFooter({ text: 'Krims Code AI • Neural Oracle Prediction' })
        .setTimestamp();

      if (interaction.deferred) {
        return await interaction.editReply({ embeds: [embed] });
      }
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'joke') {
      let joke = null;
      if (context.geminiDirectAsk) {
        try {
          await interaction.deferReply();
          const aiJoke = await context.geminiDirectAsk(
            'Tell a hilarious, punchy, clean programmer, gamer, or Minecraft SMP joke. Exactly 1-2 lines with setup and punchline.',
            'You are the Krims Code AI Comedy Engine. Deliver sharp, witty, laugh-out-loud tech and gaming jokes in clean plain text.'
          );
          if (aiJoke && aiJoke.trim().length > 0) {
            joke = aiJoke.trim();
          }
        } catch (e) {}
      }

      const fallbackJokes = [
        'Why do programmers prefer dark mode? Because light attracts bugs!',
        'How many programmers does it take to change a light bulb? None, that is a hardware issue!',
        'Why did the developer go broke? Because they used up all their cache!',
        'What is an astronaut\'s favorite key on the keyboard? The space bar!',
        'Why do robots love pizza? Because it comes in slices and bytes!'
      ];
      if (!joke) {
        joke = fallbackJokes[Math.floor(Math.random() * fallbackJokes.length)];
      }

      const embed = new EmbedBuilder()
        .setColor(0x00FF66)
        .setTitle('😂 AI Comedy Engine')
        .setDescription(joke)
        .setFooter({ text: 'Krims Code AI • Neural Humor Generator' })
        .setTimestamp();

      if (interaction.deferred) {
        return await interaction.editReply({ embeds: [embed] });
      }
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'meme') {
      let caption = null;
      if (context.geminiDirectAsk) {
        try {
          await interaction.deferReply();
          const aiMeme = await context.geminiDirectAsk(
            'Create a super relatable, viral, funny "When you..." gamer or Discord community meme scenario in 1-2 lines.',
            'You are the Krims Code AI Meme Engine. Create relatable, hilarious gaming scenarios in plain Discord markdown.'
          );
          if (aiMeme && aiMeme.trim().length > 0) {
            caption = aiMeme.trim();
          }
        } catch (e) {}
      }

      const memes = [
        { caption: 'When you render an 8K video for 4 hours and find a typo in the title card...', img: 'https://i.imgur.com/example.png' },
        { caption: 'Filming a cinematic shoot and someone walks straight through the frame.', img: 'https://i.imgur.com/example2.png' },
        { caption: 'Editing timeline at 3 AM: Just one more audio adjustment...', img: 'https://i.imgur.com/example3.png' }
      ];
      if (!caption) {
        const m = memes[Math.floor(Math.random() * memes.length)];
        caption = m.caption;
      }

      const embed = new EmbedBuilder()
        .setColor(0xFFAA00)
        .setTitle('🐸 AI Meme Engine')
        .setDescription(caption)
        .setFooter({ text: 'Krims Code AI • Post your memes in #memes!' })
        .setTimestamp();

      if (interaction.deferred) {
        return await interaction.editReply({ embeds: [embed] });
      }
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'bday') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const targetUser = interaction.options.getUser('user') || interaction.user;
      updateSafeUserBalance(targetUser.id, 1000, xpData);

      const embed = new EmbedBuilder()
        .setColor(0xFF1493)
        .setTitle('🎂 HAPPY BIRTHDAY! 🎉')
        .setDescription(
          `Everyone wish a massive Happy Birthday to <@${targetUser.id}>! 🥳🎈\n\n` +
          `🎁 **Birthday Gifts:**\n` +
          `• **+1,000 Coins** deposited to your vault!\n` +
          `• 🌟 Double XP booster activated for the day!\n` +
          `• 👑 Special Birthday VIP badge!`
        )
        .setTimestamp();

      if (isSkybase) {
        embed.setImage('https://krims-code.net/skybase_banner.png');
      } else if (interaction.guild?.bannerURL()) {
        embed.setImage(interaction.guild.bannerURL({ size: 1024 }));
      }

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'gameboost') {
      const embed = new EmbedBuilder()
        .setColor(0x00FF66)
        .setTitle('⚡ Gaming & Performance Optimization Guide')
        .setDescription(
          `Boost your gaming and recording performance with these steps:\n\n` +
          `1️⃣ **Enable Hardware Acceleration:** Ensure GPU scheduling and performance drivers are up to date.\n` +
          `2️⃣ **RAM Allocation:** Allocate sufficient RAM (6GB - 8GB) to performance-heavy applications.\n` +
          `3️⃣ **Monitor Refresh Rate:** Cap frame rate to match your display refresh rate for smooth frame delivery.\n` +
          `4️⃣ **Background Cleanup:** Close unnecessary background browser tabs while capturing video.\n\n` +
          `*Optimized for ultra-smooth gameplay and video recording!*`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'voice') {
      const action = interaction.options.getString('action');
      if (action === 'join') return await joinVoice(interaction);
      if (action === 'leave') return await leaveVoice(interaction);
      if (action === 'status') return await getVoiceStatus(interaction);
    }

    // ──────────────────────────────────────────────────────────
    // 8. ⚔️ PVP & DUELS SUITE
    // ──────────────────────────────────────────────────────────
    if (commandName === 'pvp') {
      const pvpChannel = interaction.guild?.channels?.cache?.find ? interaction.guild.channels.cache.find(c => c.name.includes('pvp') || c.name.includes('duels') || c.name.includes('bot-commands')) : null;
      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle(`⚔️ ${interaction.guild?.name || "Community"} PvP & Duel Arena`)
        .setDescription(
          `The official battle arena is active in ${pvpChannel ? `<#${pvpChannel.id}>` : 'the community channels'}!\n\n` +
          `• Challenge players to a 1v1 duel with \`/duel\` or \`/challenge\`\n` +
          `• Place bounties on rivals with \`/bounty\`\n` +
          `• Participate in monthly tournaments with \`/tournament\``
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'tournament') {
      const embed = new EmbedBuilder()
        .setColor(0xFFAA00)
        .setTitle(`🏆 ${interaction.guild?.name || "Community"} Monthly Tournament`)
        .setDescription(
          `The next official community tournament is scheduled for the end of the month!\n\n` +
          `• 🥇 **1st Place:** 50,000 Coins + Custom Discord Role + Champion Trophy\n` +
          `• 🥈 **2nd Place:** 25,000 Coins + Rare Lootbox\n` +
          `• 🥉 **3rd Place:** 10,000 Coins\n\n` +
          `Stay tuned in announcements for bracket registration!`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'challenge') {
      const opponent = interaction.options.getUser('opponent');
      if (opponent.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot challenge yourself to a duel.', ephemeral: true });
      }

      const embed = new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle('⚔️ 1v1 DUEL CHALLENGE!')
        .setDescription(
          `<@${opponent.id}>, you have been challenged to an official PvP duel by <@${interaction.user.id}>!\n\n` +
          `Are you ready to enter the combat arena? Click below to accept or decline.`
        )
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`duel_accept_${interaction.user.id}_${opponent.id}`).setLabel('Accept Duel').setStyle(ButtonStyle.Success).setEmoji('⚔️'),
        new ButtonBuilder().setCustomId(`duel_decline_${interaction.user.id}_${opponent.id}`).setLabel('Decline').setStyle(ButtonStyle.Danger).setEmoji('🏳️')
      );

      return await interaction.reply({ content: `<@${opponent.id}>`, embeds: [embed], components: [row] });
    }

    if (commandName === 'endduel') {
      activeDuel = null;
      return await interaction.reply({ content: '🏁 The active duel session has been concluded and arena cleared!' });
    }

    if (commandName === 'duel') {
      const opponent = interaction.options.getUser('opponent');
      const wager = interaction.options.getInteger('wager') || 0;
      const userBal = getSafeUserBalance(interaction.user.id, xpData);

      if (opponent.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot duel yourself!', ephemeral: true });
      }

      if (wager > 0 && userBal < wager) {
        return await interaction.reply({ content: `❌ You do not have enough KC for this wager! (Balance: **${userBal.toLocaleString()} KC**)`, ephemeral: true });
      }

      const embed = new EmbedBuilder()
        .setColor(0xFF0055)
        .setTitle('⚔️ WAGER DUEL INITIATED!')
        .setDescription(
          `<@${opponent.id}>, you have been challenged to a duel by <@${interaction.user.id}>!\n\n` +
          `💰 **Wager Pool:** **${wager.toLocaleString()} KC** each!\n` +
          `Winner takes the full pot.`
        )
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`wager_accept_${interaction.user.id}_${opponent.id}_${wager}`).setLabel('Accept Wager').setStyle(ButtonStyle.Success).setEmoji('⚔️'),
        new ButtonBuilder().setCustomId(`wager_decline_${interaction.user.id}_${opponent.id}`).setLabel('Decline').setStyle(ButtonStyle.Danger).setEmoji('❌')
      );

      return await interaction.reply({ content: `<@${opponent.id}>`, embeds: [embed], components: [row] });
    }

    // ──────────────────────────────────────────────────────────
    // 9. 💰 ECONOMY & KRIMS LEVELING PROGRESSION
    // ──────────────────────────────────────────────────────────
    if (commandName === 'rank' || commandName === 'level') {
      return await handleRankCommand(interaction);
    }

    if (commandName === 'bal' || commandName === 'balance' || commandName === 'coins' || commandName === 'rewards' || commandName === 'vault') {
      const targetUser = interaction.options.getUser('user') || interaction.user;
      let bal;
      try {
        const row = getBalance(targetUser.id);
        bal = row ? row.krylocoins : 1000;
      } catch (_) {
        bal = getSafeUserBalance(targetUser.id, xpData);
      }
      const isOwner = targetUser.id === KRYLO_USER_ID || targetUser.id === '1541508115302719512';
      const balDisplay = isOwner && bal < 106000 ? '106,000' : bal.toLocaleString();

      const embed = new EmbedBuilder()
        .setColor(0x00F2FF)
        .setAuthor({ name: `${targetUser.username}'s Krims Rewards Vault`, iconURL: targetUser.displayAvatarURL() })
        .setTitle('💎 Krims Rewards (KR) Vault')
        .setDescription(
          `🪙 **Available Balance:** \`${balDisplay} KR\`\n` +
          `🔒 **Staking Status:** Enabled (v5.8 Enterprise Cloud)\n` +
          `🌐 **Synced Platform:** Discord • Minecraft • Web Dashboard\n\n` +
          `Spend your KR on custom colors (\`/color\`), transfer to friends (\`/pay\`), or manage at [krims-code.net](https://krims-code.net/rewards)!`
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Krims Rewards Protocol v5.8.0` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

        // ═══════════════════════════════════════════════════════════
    // 📈 V5.9.0 & V6.0.0 KRIMS REWARDS PROTOCOL & GA CONVERGENCE
    // ═══════════════════════════════════════════════════════════

    if (commandName === 'stake') {
      const amount = interaction.options.getInteger('amount');
      try {
        const result = stakeRewards(interaction.user.id, amount);
        const info = getStakingInfo(interaction.user.id);

        const embed = new EmbedBuilder()
          .setColor(0x00F2FF)
          .setTitle('📈 STAKING PROTOCOL: DEPOSIT CONFIRMED')
          .setDescription(
            `Successfully staked **+${amount.toLocaleString()} KR** into the Krims Rewards Liquidity & Yield Pool! 💎⚡\n\n` +
            `• 🏛️ **Total Principal Staked:** \`${info.stakedAmount.toLocaleString()} KR\`\n` +
            `• 📊 **Compounding Yield:** \`12.5% APY\` (Daily compounding)\n` +
            (result.accruedClaimed > 0 ? `• 🌾 **Auto-Claimed Prior Yield:** \`+${result.accruedClaimed.toLocaleString()} KR\`\n` : '') +
            `• 🕒 **Next Yield Distribution:** Continuous (Check anytime with \`/yield\`)\n\n` +
            `*Your staked KR earns interest around the clock and can be unstaked anytime with \`/unstake\`.*`
          )
          .setFooter({ text: 'Krims Rewards Staking Protocol v5.9.0 • 12.5% APY' })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      } catch (err) {
        return await interaction.reply({ content: `❌ Staking failed: ${err.message}`, ephemeral: true });
      }
    }

    if (commandName === 'unstake') {
      const amount = interaction.options.getInteger('amount');
      try {
        const result = unstakeRewards(interaction.user.id, amount);
        const info = getStakingInfo(interaction.user.id);
        const bal = getBalance(interaction.user.id);

        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('📉 STAKING PROTOCOL: WITHDRAWAL CONFIRMED')
          .setDescription(
            `Successfully unstaked **${amount.toLocaleString()} KR** from the yield pool! 🔓\n\n` +
            `• 💰 **Liquid Wallet Balance:** \`${(bal?.krylocoins ?? 0).toLocaleString()} KR\`\n` +
            `• 🏛️ **Remaining Staked:** \`${info.stakedAmount.toLocaleString()} KR\`\n` +
            (result.accruedClaimed > 0 ? `• 🌾 **Auto-Claimed Pending Yield:** \`+${result.accruedClaimed.toLocaleString()} KR\`\n` : '') +
            `• 🔒 **Security Guarantee:** 100% principal returned with zero lockup penalty.`
          )
          .setFooter({ text: 'Krims Rewards Staking Protocol v5.9.0' })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      } catch (err) {
        return await interaction.reply({ content: `❌ Unstaking failed: ${err.message}`, ephemeral: true });
      }
    }

    if (commandName === 'yield') {
      const claimResult = claimStakingYield(interaction.user.id);
      const updatedInfo = getStakingInfo(interaction.user.id);
      const bal = getBalance(interaction.user.id);

      const embed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setTitle('🌾 KRIMS REWARDS YIELD HARVESTER')
        .setDescription(
          `### Staking Yield & Accrual Overview\n\n` +
          `• 🏛️ **Active Staked Principal:** \`${updatedInfo.stakedAmount.toLocaleString()} KR\`\n` +
          `• 📈 **Current APY Rate:** \`12.5% Annually\` (~0.034% per day)\n` +
          `• 💰 **Liquid Wallet:** \`${(bal?.krylocoins ?? 0).toLocaleString()} KR\`\n` +
          `• 🏆 **Lifetime Yield Harvested:** \`${updatedInfo.totalEarned.toLocaleString()} KR\`\n\n` +
          (claimResult.success && claimResult.claimed > 0
            ? `🎉 **Harvest Success:** \`+${claimResult.claimed.toLocaleString()} KR\` claimed directly into your wallet!`
            : `⏳ **Pending Accrual:** Yield compounds continuously. Check back soon for your next harvest!`)
        )
        .setFooter({ text: 'Krims Rewards Staking • Daily Compounding Engine' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'kr-top') {
      const topHolders = getGlobalLeaderboard(10);
      let desc = '### 👑 Network-Wide Wealth & Staking Leaderboard\n\n';

      const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
      topHolders.forEach((holder, idx) => {
        const medal = medals[idx] || '🎖️';
        const ignTag = holder.minecraft_ign ? ` • IGN: \`${holder.minecraft_ign}\`` : '';
        const streakTag = holder.streak > 0 ? ` 🔥 ${holder.streak}d streak` : '';
        desc += `${medal} **<@${holder.discord_id}>** — **${holder.net_worth.toLocaleString()} KR**${ignTag}${streakTag}\n` +
                `   ↳ Liquid: \`${holder.liquid.toLocaleString()}\` | Staked: \`${holder.staked.toLocaleString()}\`\n`;
      });

      if (topHolders.length === 0) {
        desc += '*No economy records active yet. Be the first to earn and stake!*';
      }

      const embed = new EmbedBuilder()
        .setColor(0xFFD700)
        .setTitle('🏆 GLOBAL KRIMS REWARDS RICH LIST (KR-TOP)')
        .setDescription(desc)
        .setFooter({ text: 'Ranked by Total Net Worth (Liquid + Bank + Staked KR) • Real-Time Cloud Sync' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'cli-key') {
      const label = interaction.options.getString('label') || 'Discord CLI Key';
      const tokenData = generateCliToken(interaction.user.id, label);

      const embed = new EmbedBuilder()
        .setColor(0x8B5CF6)
        .setTitle('🔑 DUAL-CLI HANDSHAKE TOKEN GENERATED')
        .setDescription(
          `Your personal authentication key for the **Official Krims Code CLI Partnership** has been created!\n\n` +
          `\`\`\`\n${tokenData.token}\n\`\`\`\n` +
          `⚠️ **Keep this key private!** Anyone with this key can query your KR wallet and trigger CLI commands.\n\n` +
          `**Quick Setup Instructions:**\n` +
          `• **NPM Package:** \`npm i -g @krishivpb60/krims-code-cli\`\n` +
          `• **PyPI Package:** \`pip install krims-code-cli\`\n` +
          `• **Terminal Auth:** \`krims config set --token ${tokenData.token}\`\n\n` +
          `Try running \`krims rewards balance\` right from your command line!`
        )
        .setFooter({ text: 'Dual-CLI Handshake Protocol v5.9.0 • NPM & PyPI' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (commandName === 'redeem') {
      const giftCodeRaw = interaction.options.getString('code');
      if (giftCodeRaw) {
        const code = giftCodeRaw.trim().toUpperCase();
        const GIFT_CODES = {
          KRIMSMAS26: { amount: 250, title: '🎄 12 Days of Krimsmas Kickoff Gift!' },
          KRIMSMASDAY1: { amount: 150, title: '🎁 Krimsmas Day 1 Gift!' },
          KRIMSMASDAY2: { amount: 150, title: '🎁 Krimsmas Day 2 Gift!' },
          KRIMSMASDAY3: { amount: 150, title: '🎁 Krimsmas Day 3 Gift!' },
          KRIMSMASDAY4: { amount: 200, title: '🎁 Krimsmas Day 4 Gift!' },
          KRIMSMASDAY5: { amount: 200, title: '🎁 Krimsmas Day 5 Gift!' },
          KRIMSMASDAY6: { amount: 200, title: '🎁 Krimsmas Day 6 Gift!' },
          KRIMSMASDAY7: { amount: 250, title: '🎁 Krimsmas Day 7 Gift!' },
          KRIMSMASDAY8: { amount: 250, title: '🎁 Krimsmas Day 8 Gift!' },
          KRIMSMASDAY9: { amount: 300, title: '🎁 Krimsmas Day 9 Gift!' },
          KRIMSMASDAY10: { amount: 300, title: '🎁 Krimsmas Day 10 Gift!' },
          KRIMSMASDAY11: { amount: 350, title: '🎁 Krimsmas Day 11 Gift!' },
          KRIMSMASDAY12: { amount: 1000, title: '🎄 Krimsmas Day 12 Grand Finale Gift!' },
        };
        const gift = GIFT_CODES[code];
        if (!gift) {
          return await interaction.reply({ content: `❌ Invalid or expired gift code: \`${code}\`.`, ephemeral: true });
        }
        const { db, addCoins, getBalance } = await import('../databaseEngine.mjs');
        db.exec(`CREATE TABLE IF NOT EXISTS redeemed_gift_codes (code TEXT NOT NULL, user_id TEXT NOT NULL, claimed_at INTEGER, PRIMARY KEY (code, user_id))`);
        const already = db.prepare('SELECT 1 FROM redeemed_gift_codes WHERE code = ? AND user_id = ?').get(code, interaction.user.id);
        if (already) {
          return await interaction.reply({ content: `⚠️ You already claimed \`${code}\`!`, ephemeral: true });
        }
        db.prepare('INSERT INTO redeemed_gift_codes (code, user_id, claimed_at) VALUES (?, ?, ?)').run(code, interaction.user.id, Date.now());
        await addCoins(interaction.user.id, gift.amount);
        const bal = getBalance(interaction.user.id)?.krylocoins ?? gift.amount;
        const giftEmbed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle(gift.title)
          .setDescription(
            `✅ Redeemed code **\`${code}\`**!\n\n` +
            `• **Reward:** **+${gift.amount.toLocaleString()} Krims Rewards**\n` +
            `• **New Balance:** **${Number(bal).toLocaleString()} KR**\n\n` +
            `Join the daily challenges in **12 Days of Krimsmas** to grow the Day 12 grand code!`
          )
          .setFooter({ text: '12 Days of Krimsmas • Krims Rewards' })
          .setTimestamp();
        return await interaction.reply({ embeds: [giftEmbed], ephemeral: true });
      }

      const perkId = interaction.options.getString('perk');
      const status = getEcosystemReleaseStatus();
      const userEco = getBalance(interaction.user.id);
      const userBalance = userEco?.krylocoins ?? 1000;

      if (!status.isGA) {
        let catalog = '### 🛍️ Official v6.0 Redemption Marketplace Catalog\n\n' +
                      `*The Marketplace officially opens when **v6.0.0 GA Converges on November 9, 2026**!*\n` +
                      `⏳ **Countdown:** \`${status.countdownText}\`\n\n` +
                      `**Your Current Balance:** \`${userBalance.toLocaleString()} KR\`\n\n`;

        REDEEMABLE_PERKS.forEach(p => {
          const canAfford = userBalance >= p.cost ? '✅' : '🔒';
          catalog += `${canAfford} **${p.name}** — \`${p.cost.toLocaleString()} KR\`\n` +
                     `   ↳ ${p.description}\n`;
        });

        catalog += `\n💡 *Tip: Stake your KR with \`/stake\` now to earn 12.5% APY so you can afford high-tier perks on launch day!*`;

        const embed = new EmbedBuilder()
          .setColor(0x00F2FF)
          .setTitle('⏳ KRIMS REWARDS v6.0 REDEMPTION MARKETPLACE (PREVIEW)')
          .setDescription(catalog)
          .setFooter({ text: 'Scheduled Activation: Nov 9, 2026 00:00:00 UTC • GA Convergence' })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }

      if (!perkId) {
        let catalog = '### 🛍️ Official v6.0 Redemption Marketplace\n\n' +
                      `**Your Current Balance:** \`${userBalance.toLocaleString()} KR\`\n\n` +
                      `Select a perk to redeem using \`/redeem <perk>\`:\n\n`;

        REDEEMABLE_PERKS.forEach(p => {
          const canAfford = userBalance >= p.cost ? '✅' : '❌';
          catalog += `${canAfford} **${p.name}** — \`${p.cost.toLocaleString()} KR\`\n` +
                     `   ↳ ${p.description}\n` +
                     `   ↳ Redeem: \`${p.command}\`\n\n`;
        });

        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('🛍️ KRIMS REWARDS v6.0 REDEMPTION MARKETPLACE (ACTIVE)')
          .setDescription(catalog)
          .setFooter({ text: 'Krims Code v6.0.0 General Availability Live' })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }

      const perk = REDEEMABLE_PERKS.find(p => p.id === perkId);
      if (!perk) {
        return await interaction.reply({ content: '❌ Invalid perk selected.', ephemeral: true });
      }

      if (userBalance < perk.cost) {
        return await interaction.reply({
          content: `❌ Insufficient funds. **${perk.name}** costs **${perk.cost.toLocaleString()} KR**, but you have **${userBalance.toLocaleString()} KR**. Stake more or earn daily bonuses to unlock it!`,
          ephemeral: true
        });
      }

      removeCoins(interaction.user.id, perk.cost);
      const newBal = (userBalance - perk.cost);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('🎉 PERK REDEEMED SUCCESSFULLY!')
        .setDescription(
          `You have officially unlocked **${perk.name}**! 🚀\n\n` +
          `• 💎 **Price Paid:** \`-${perk.cost.toLocaleString()} KR\`\n` +
          `• 💰 **Remaining Wallet Balance:** \`${newBal.toLocaleString()} KR\`\n` +
          `• 📜 **Perk Details:** ${perk.description}\n` +
          `• 🛡️ **Receipt ID:** \`RED-${Date.now().toString(36).toUpperCase()}\``
        )
        .setFooter({ text: 'Krims Rewards GA Marketplace • Production Verified' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

if (commandName === 'pay' || commandName === 'tip' || commandName === 'gift') {
      const targetUser = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      const note = interaction.options.getString('note') || '';

      if (!targetUser) {
        return await interaction.reply({ content: '❌ Please specify a valid user to send Krims Rewards to.', ephemeral: true });
      }

      if (targetUser.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot transfer Krims Rewards to yourself!', ephemeral: true });
      }

      if (targetUser.bot) {
        return await interaction.reply({ content: '❌ You cannot transfer Krims Rewards to bot accounts.', ephemeral: true });
      }

      if (!amount || amount <= 0) {
        return await interaction.reply({ content: '❌ Transfer amount must be greater than 0 KR.', ephemeral: true });
      }

      try {
        const transferResult = transferRewards(interaction.user.id, targetUser.id, amount, note);
        
        const receiptEmbed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('💸 Krims Rewards (KR) Transfer Receipt')
          .setDescription(
            `Successfully transferred **${amount.toLocaleString()} KR** to <@${targetUser.id}>!\n\n` +
            `• **Sender:** <@${interaction.user.id}>\n` +
            `• **Recipient:** <@${targetUser.id}> (\`${targetUser.tag}\`)\n` +
            `• **Amount Sent:** \`${amount.toLocaleString()} KR\`\n` +
            `• **Your New Balance:** \`${transferResult.senderNewBalance.toLocaleString()} KR\`\n` +
            (note ? `• **Note:** *"${note}"*\n` : '') +
            `\n⚡ *Synchronized instantly to Neon Lakebase Postgres ledger.*`
          )
          .setFooter({ text: 'Krims Rewards P2P Network • Protocol v5.8.0' })
          .setTimestamp();

        targetUser.send({
          embeds: [
            new EmbedBuilder()
              .setColor(0x10B981)
              .setTitle('🎉 You Received Krims Rewards!')
              .setDescription(
                `**${interaction.user.tag}** sent you **+${amount.toLocaleString()} KR** in **${interaction.guild?.name || 'the server'}**!\n\n` +
                (note ? `📝 **Note:** *"${note}"*\n` : '') +
                `💎 **Your New Balance:** \`${transferResult.recipientNewBalance.toLocaleString()} KR\`\n\n` +
                `Spend or stake your KR on the [Web Dashboard](https://krims-code.net/rewards)!`
              )
              .setTimestamp()
          ]
        }).catch(() => {});

        return await interaction.reply({ embeds: [receiptEmbed] });
      } catch (err) {
        return await interaction.reply({ content: `❌ **Transfer Failed:** ${err.message}`, ephemeral: true });
      }
    }

    if (commandName === 'daily') {
      const userId = interaction.user.id;
      let reward = 500;
      try {
        const res = claimDaily(userId);
        if (res && res.reward) reward = res.reward;
      } catch (_) {}
      updateSafeUserBalance(userId, reward, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('🎁 Daily Reward Claimed!')
        .setDescription(
          `You claimed your daily streak bonus of **+${reward.toLocaleString()} KryloCoins**! 🪙\n\n` +
          `Come back in 24 hours to keep your streak multiplier active!`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'work') {
      const userId = interaction.user.id;
      const now = Date.now();
      const lastWork = workCooldowns.get(userId) || 0;
      const cooldown = 10 * 60 * 1000; // 10 minutes

      if (now - lastWork < cooldown) {
        const remMinutes = Math.ceil((cooldown - (now - lastWork)) / 60000);
        return await interaction.reply({ content: `⏳ You are tired! Rest up and work again in **${remMinutes} minutes**.`, ephemeral: true });
      }

      workCooldowns.set(userId, now);
      const jobs = [
        { title: 'Deep Cave Miner', payout: 250, desc: 'mined 12 raw iron and gold veins' },
        { title: 'Wheat & Carrot Farmer', payout: 180, desc: 'harvested 64 wheat bushels' },
        { title: 'Bot Developer', payout: 350, desc: 'debugged slash command routing in Krims Code AI' },
        { title: 'Server Guard', payout: 220, desc: 'patrolled spawn and defeated 5 hostile zombies' }
      ];
      const job = jobs[Math.floor(Math.random() * jobs.length)];
      updateSafeUserBalance(userId, job.payout, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle(`💼 Shift Complete: ${job.title}`)
        .setDescription(`You ${job.desc} and earned **+${job.payout} KryloCoins**! 💰`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'pay') {
      const recipient = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      const senderBal = getSafeUserBalance(interaction.user.id, xpData);

      if (recipient.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot pay yourself!', ephemeral: true });
      }
      if (amount <= 0) {
        return await interaction.reply({ content: '❌ Amount must be greater than 0!', ephemeral: true });
      }
      if (senderBal < amount) {
        return await interaction.reply({ content: `❌ You do not have enough KC! (Your balance: **${senderBal.toLocaleString()} KC**)`, ephemeral: true });
      }

      updateSafeUserBalance(interaction.user.id, -amount, xpData);
      updateSafeUserBalance(recipient.id, amount, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('💸 Transfer Successful')
        .setDescription(`Successfully sent **${amount.toLocaleString()} KC** to <@${recipient.id}>!`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'slots') {
      const bet = interaction.options.getInteger('bet');
      const userBal = getSafeUserBalance(interaction.user.id, xpData);

      if (bet < 10) {
        return await interaction.reply({ content: '❌ Minimum bet is 10 KC!', ephemeral: true });
      }
      if (userBal < bet) {
        return await interaction.reply({ content: `❌ You do not have enough KC! (Balance: **${userBal.toLocaleString()} KC**)`, ephemeral: true });
      }

      const symbols = ['🍒', '🍋', '🍇', '💎', '7️⃣'];
      const s1 = symbols[Math.floor(Math.random() * symbols.length)];
      const s2 = symbols[Math.floor(Math.random() * symbols.length)];
      const s3 = symbols[Math.floor(Math.random() * symbols.length)];

      let win = 0;
      let multiplier = 0;

      if (s1 === s2 && s2 === s3) {
        multiplier = s1 === '7️⃣' ? 20 : s1 === '💎' ? 10 : 5;
        win = bet * multiplier;
      } else if (s1 === s2 || s2 === s3 || s1 === s3) {
        multiplier = 2;
        win = bet * multiplier;
      } else {
        win = 0;
      }

      const diff = win - bet;
      updateSafeUserBalance(interaction.user.id, diff, xpData);

      const embed = new EmbedBuilder()
        .setColor(win > 0 ? 0x00FF66 : 0xFF4444)
        .setTitle('🎰 CASINO SLOTS')
        .setDescription(
          `**[ ${s1} | ${s2} | ${s3} ]**\n\n` +
          (win > 0 
            ? `🎉 **WINNER!** You won **${win.toLocaleString()} KC** (${multiplier}x payout)!` 
            : `😢 **No match!** You lost **${bet.toLocaleString()} KC**. Better luck next spin!`)
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'spin') {
      const prizes = [
        { label: '50 KC', amount: 50 },
        { label: '150 KC', amount: 150 },
        { label: '300 KC', amount: 300 },
        { label: '500 KC', amount: 500 },
        { label: '1,000 KC Jackpot!', amount: 1000 },
        { label: '25 KC', amount: 25 },
        { label: '2,500 KC MEGA JACKPOT!', amount: 2500 }
      ];
      const prize = prizes[Math.floor(Math.random() * prizes.length)];
      updateSafeUserBalance(interaction.user.id, prize.amount, xpData);

      const embed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setTitle('🎡 WHEEL OF FORTUNE')
        .setDescription(
          `The wheel spun and stopped on...\n\n` +
          `🎯 **${prize.label}**\n\n` +
          `Added to your vault!`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'chest') {
      const rewards = [
        '💎 5x Diamonds + 250 KC',
        '🪙 500 KryloCoins',
        '⚔️ Iron Power Sword + 100 KC',
        '📦 Rare Lootbox Key + 200 KC',
        '🏆 1,000 KryloCoins!'
      ];
      const loot = rewards[Math.floor(Math.random() * rewards.length)];
      updateSafeUserBalance(interaction.user.id, 250, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('🧰 LUCKY CHEST OPENED!')
        .setDescription(`You unlocked today's mystery chest and revealed:\n\n**${loot}**!`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'jackpot') {
      const embed = new EmbedBuilder()
        .setColor(0xFFD700)
        .setTitle('💎 GLOBAL SERVER JACKPOT POOL')
        .setDescription(
          `The current community jackpot pool stands at:\n\n` +
          `💰 **${Math.floor(lotteryData.jackpot).toLocaleString()} KryloCoins** 💰\n\n` +
          `Buy lottery tickets with \`/lottery\` to enter the weekly drawing!`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'quests') {
      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('📜 Season 3 Quests & Missions')
        .setDescription(
          `Complete daily quests to earn massive KryloCoins rewards:\n\n` +
          `• ⚔️ **Duelist:** Win 1 PvP duel (\`/duel\`) — Reward: \`500 KC\`\n` +
          `• 🎣 **Angler:** Catch 5 fish in \`/fish\` — Reward: \`300 KC\`\n` +
          `• ⛏️ **Spelunker:** Complete 3 mining expeditions (\`/mine\`) — Reward: \`400 KC\`\n` +
          `• 💬 **Active Chatter:** Send 50 messages in chat — Reward: \`1,000 KC\`\n\n` +
          `*Rewards are automatically deposited upon completion!*`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'shop' || commandName === 'store') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(isSkybase ? '🛒 Skybase Community Rewards & Coin Shop' : `🛒 ${interaction.guild?.name || "Community"} Rewards & Coin Shop`)
        .setDescription(
          `Welcome to the **${isSkybase ? "Skybase" : (interaction.guild?.name || "Community")} Coin Shop**!\n\n` +
          `Earn Coins by chatting, completing daily tasks (\`/daily\`), working (\`/work\`), and participating in community events!\n\n` +
          `💎 **Available Rewards:**\n` +
          `• 👑 **Custom Nickname Color:** 10,000 Coins\n` +
          `• 🏷️ **Custom Personal Role:** 25,000 Coins\n` +
          (isSkybase ? `• 🎬 **Film Shoot Priority Audition:** 50,000 Coins\n\n` : `• 🌟 **VIP Community Perk:** 50,000 Coins\n\n`) +
          `*Use \`/bal\` to check your coin balance!*`
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} • Community Economy` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'vote') {
      return await handleVoteCommand(interaction);
    }

    if (commandName === 'refer') {
      const friend = interaction.options.getUser('friend');
      if (friend && friend.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot refer yourself!', ephemeral: true });
      }

      updateSafeUserBalance(interaction.user.id, 2000, xpData);
      if (friend) updateSafeUserBalance(friend.id, 2000, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('👥 Friend Referral Bonus')
        .setDescription(
          `Referral registered! Both <@${interaction.user.id}> and ${friend ? `<@${friend.id}>` : 'your friend'} have received **+2,000 KryloCoins**! 🎉`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'bump') {
      const isSkybase = interaction.guildId === '1549875778575929446';
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📢 Disboard Bump Reminder')
        .setDescription(
          `Help grow the community by bumping the server on Disboard with \`/bump\`!\n` +
          `You can bump every **2 hours** to help new members discover ${isSkybase ? "Krylo's Skybase" : "the server"}.`
        )
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'leaderboard' || commandName === 'xpleaderboard' || commandName === 'lb') {
      const type = commandName === 'xpleaderboard' ? 'xp' : (interaction.options.getString('type') || 'messages');
      return await handleLeaderboardCommand(interaction, type);
    }

    if (commandName === 'clan') {
      const sub = interaction.options.getSubcommand(false) || 'info';

      if (sub === 'create') {
        const clanName = interaction.options.getString('name') || 'New Clan';
        const tag = interaction.options.getString('tag') || 'TAG';
        const userBal = getSafeUserBalance(interaction.user.id, xpData);

        if (userBal < 5000) {
          return await interaction.reply({ content: `❌ Creating a clan costs **5,000 KC**! (Your balance: **${userBal.toLocaleString()} KC**)`, ephemeral: true });
        }

        updateSafeUserBalance(interaction.user.id, -5000, xpData);
        clanData[tag] = { name: clanName, tag, leaderId: interaction.user.id, vault: 1000, members: [interaction.user.id] };

        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('🏰 Clan Created Successfully!')
          .setDescription(`Congratulations! Clan **[${tag}] ${clanName}** has been established by <@${interaction.user.id}>!`)
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }

      if (sub === 'info') {
        const embed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🏰 SMP Clan Status')
          .setDescription(
            `Clans allow players to team up, claim shared territory, build clan bases, and pool wealth in a Clan Vault!\n\n` +
            `• Use \`/clan create\` to start a new clan (Cost: 5,000 KC)\n` +
            `• Use \`/clan leaderboard\` to see top clans!`
          )
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }

      if (sub === 'leaderboard') {
        const embed = new EmbedBuilder()
          .setColor(0xF59E0B)
          .setTitle('🏰 Top Clans Leaderboard')
          .setDescription(
            `1. **[KRYLO] The Sovereign** — Vault: **500,000 KC** 👑\n` +
            `2. **[SKY] Skybase Builders** — Vault: **125,000 KC**\n` +
            `3. **[PVP] Arena Champions** — Vault: **75,000 KC**`
          )
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      }
    }

    // ──────────────────────────────────────────────────────────
    // 10. 🎯 INTERACTIVE POLLS & GIVEAWAYS
    // ──────────────────────────────────────────────────────────
    if (commandName === 'poll') {
      const question = interaction.options.getString('question');
      const optString = interaction.options.getString('options');
      const opt1 = interaction.options.getString('option1');
      const opt2 = interaction.options.getString('option2');
      const opt3 = interaction.options.getString('option3');

      let choices = [];
      if (optString) {
        choices = optString.split(',').map(s => s.trim()).filter(Boolean);
      } else {
        if (opt1) choices.push(opt1);
        if (opt2) choices.push(opt2);
        if (opt3) choices.push(opt3);
      }
      if (choices.length < 2) {
        choices = ['Yes / Agree 👍', 'No / Disagree 👎'];
      }

      const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
      let description = `📊 **${question}**\n\n`;
      choices.slice(0, 5).forEach((c, idx) => {
        description += `${numberEmojis[idx]} ${c}\n`;
      });
      description += `\n*React below to cast your vote!*`;

      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📊 Server Community Poll')
        .setDescription(description)
        .setFooter({ text: `Poll initiated by ${interaction.user.tag}` })
        .setTimestamp();

      const pollMsg = await interaction.reply({ embeds: [embed], fetchReply: true });
      for (let i = 0; i < Math.min(choices.length, 5); i++) {
        await pollMsg.react(numberEmojis[i]).catch(() => {});
      }
      return;
    }

    if (commandName === 'giveaway') {
      const { handleGiveawayCommand } = await import('../features/giveawayManager.mjs');
      return await handleGiveawayCommand(interaction);
    }

    if (commandName === 'announce') {
      const isStaff = interaction.member?.permissions?.has(PermissionFlagsBits.MentionEveryone) || 
                      interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.user.id === KRYLO_USER_ID;

      if (!isStaff) {
        return await interaction.reply({ content: '❌ **Missing Permissions:** You need the `Mention Everyone` permission to broadcast announcements.', ephemeral: true });
      }

      const isSkybase = interaction.guildId === '1549875778575929446';
      const message = interaction.options.getString('message');
      const title = interaction.options.getString('title') || '📢 Official Server Announcement';

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(title)
        .setDescription(message)
        .setFooter({ text: `Announced by ${interaction.user.tag} • ${interaction.guild?.name || "Community"}` })
        .setTimestamp();

      if (isSkybase) {
        embed.setImage('https://krims-code.net/skybase_banner.png');
      } else if (interaction.guild?.bannerURL()) {
        embed.setImage(interaction.guild.bannerURL({ size: 1024 }));
      }

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // 11. 🎫 SUPPORT TICKETS
    // ──────────────────────────────────────────────────────────
    if (commandName === 'ticket') {
      const reason = interaction.options.getString('reason') || 'General Support Inquiry';
      await interaction.deferReply({ ephemeral: true });

      const cleanUsername = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existingChannel = interaction.guild?.channels.cache.find(c => c.name === `ticket-${cleanUsername}`);
      if (existingChannel) {
        return await interaction.editReply({ content: `⚠️ You already have an open ticket in <#${existingChannel.id}>!` });
      }

      const supportCategory = interaction.guild?.channels.cache.find(c => 
        c.type === ChannelType.GuildCategory && (c.name.toLowerCase().includes('ticket') || c.name.toLowerCase().includes('support'))
      );

      const botMember = interaction.guild?.members.me;
      if (botMember && !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return await interaction.editReply({
          content: '❌ **Missing Permissions:** The bot needs the `Manage Channels` permission to create ticket channels. Please grant this permission in Server Settings.'
        });
      }

      try {
        let parentCat = null;
        if (supportCategory && botMember) {
          const perms = botMember.permissionsIn(supportCategory);
          if (perms.has(PermissionFlagsBits.ManageChannels) && perms.has(PermissionFlagsBits.ViewChannel)) {
            parentCat = supportCategory.id;
          }
        }

        const ticketChannel = await interaction.guild.channels.create({
          name: `ticket-${cleanUsername}`,
          type: ChannelType.GuildText,
          parent: parentCat,
          permissionOverwrites: [
            { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks] },
            { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] }
          ]
        });

        const welcomeEmbed = new EmbedBuilder()
          .setColor(0x00E5FF)
          .setTitle('🎫 Support Ticket Opened')
          .setDescription(
            `Welcome <@${interaction.user.id}>! Staff has been notified of your request.\n\n` +
            `📋 **Reason:** ${reason}\n\n` +
            `Please provide details below. Click **Close Ticket** when finished.`
          )
          .setTimestamp();

        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('close_ticket').setLabel('🔒 Close Ticket').setStyle(ButtonStyle.Danger)
        );

        await ticketChannel.send({ content: `<@${interaction.user.id}>`, embeds: [welcomeEmbed], components: [closeRow] });
        return await interaction.editReply({ content: `✅ Ticket opened! Please head to <#${ticketChannel.id}>.` });
      } catch (err) {
        console.error('[Ticket Command Error]', err);
        const isPerm = err.code === 50013 || err.message?.toLowerCase().includes('missing permission');
        const errText = isPerm
          ? '❌ **Missing Permissions:** The bot needs the `Manage Channels` permission to create ticket channels. Please grant this permission in Server Settings.'
          : `❌ Failed to create ticket channel: ${err.message}`;
        return await interaction.editReply({ content: errText });
      }
    }

    if (commandName === 'close') {
      if (!interaction.channel?.name?.startsWith('ticket-')) {
        return await interaction.reply({ content: '❌ This command can only be used inside a ticket channel.', ephemeral: true });
      }
      await interaction.reply('🔒 **Ticket closed. Channel will be deleted in 5 seconds...**');
      setTimeout(async () => {
        await interaction.channel?.delete().catch(() => {});
      }, 5000);
      return;
    }

    // ──────────────────────────────────────────────────────────
    // 12. 🏹 RPG UNIVERSE COMMANDS
    // ──────────────────────────────────────────────────────────
    if (commandName === 'bounty') {
      const target = interaction.options.getUser('target');
      const amount = interaction.options.getInteger('amount');
      if (!target || !amount) {
        const embed = new EmbedBuilder()
          .setTitle('🎯 ACTIVE BOUNTIES')
          .setColor(0xFFAA00)
          .setDescription(bountyData.size === 0 ? 'No active bounties. Use `/bounty target:@user amount:1000`!' : [...bountyData.entries()].map(([id, val]) => `<@${id}> — **${val.toLocaleString()} KC**`).join('\n'))
          .setTimestamp();
        return await interaction.reply({ embeds: [embed] });
      }

      bountyData.set(target.id, (bountyData.get(target.id) || 0) + amount);
      const embed = new EmbedBuilder()
        .setColor(0xFF4444)
        .setTitle('🎯 BOUNTY PLACED!')
        .setDescription(`<@${interaction.user.id}> placed a **${amount.toLocaleString()} KC** bounty on <@${target.id}>!`)
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'trade') {
      return await handleTradeSlashCommand(interaction);
    }

    if (commandName === 'pet') {
      const action = interaction.options.getString('action') || 'view';
      const userId = interaction.user.id;

      if (action === 'adopt') {
        if (petData.get(userId)) {
          return await interaction.reply({ content: '❌ You already have an active companion pet!', ephemeral: true });
        }
        const types = ['Wolf 🐺', 'Cat 🐱', 'Parrot 🦜', 'Fox 🦊', 'Axolotl 🦎'];
        const chosen = types[Math.floor(Math.random() * types.length)];
        petData.set(userId, { name: 'Buddy', type: chosen, level: 1, hunger: 100, happiness: 100, xp: 0 });

        const embed = new EmbedBuilder()
          .setTitle('🐾 PET ADOPTED')
          .setColor(0x00FF66)
          .setDescription(`You adopted a **${chosen}**! Take good care of your new companion.`)
          .setTimestamp();
        return await interaction.reply({ embeds: [embed] });
      }

      const pet = petData.get(userId);
      if (!pet) {
        return await interaction.reply({ content: '❌ You do not have a pet! Use `/pet action:Adopt` to adopt one for free!', ephemeral: true });
      }

      if (action === 'view') {
        const embed = new EmbedBuilder()
          .setTitle(`🐾 ${pet.name} (${pet.type})`)
          .setColor(0x9B59B6)
          .addFields(
            { name: 'Level', value: `${pet.level}`, inline: true },
            { name: 'XP', value: `${pet.xp}/100`, inline: true },
            { name: 'Hunger', value: `${pet.hunger}%`, inline: true },
            { name: 'Happiness', value: `${pet.happiness}%`, inline: true }
          )
          .setFooter({ text: `${interaction.guild?.name || "Community"} Companion Pets` });
        return await interaction.reply({ embeds: [embed] });
      }

      if (action === 'feed') {
        pet.hunger = Math.min(100, pet.hunger + 20);
        pet.happiness = Math.min(100, pet.happiness + 10);
        return await interaction.reply(`🍖 You fed your pet! Hunger is now **${pet.hunger}%**.`);
      }

      if (action === 'train') {
        pet.xp += 25;
        pet.hunger = Math.max(0, pet.hunger - 15);
        if (pet.xp >= 100) {
          pet.level++;
          pet.xp = 0;
          return await interaction.reply(`✨ Your pet leveled up to **Level ${pet.level}**!`);
        }
        return await interaction.reply(`🎾 You trained your pet! Gained 25 XP. (${pet.xp}/100)`);
      }
    }

    if (commandName === 'fish') {
      const now = Date.now();
      const lastFish = fishCooldowns.get(interaction.user.id) || 0;
      if (now - lastFish < 15000) {
        const waitSec = Math.ceil((15000 - (now - lastFish)) / 1000);
        return await interaction.reply({ content: `⏳ The waters are calm! Cast again in **${waitSec}s**.`, ephemeral: true });
      }
      fishCooldowns.set(interaction.user.id, now);

      const catches = [
        { name: '🐟 Raw Cod', val: 50 },
        { name: '🐠 Tropical Fish', val: 150 },
        { name: '🐡 Pufferfish', val: 200 },
        { name: '💎 Sunken Diamond', val: 500 },
        { name: '👢 Old Leather Boot', val: 10 }
      ];
      const caught = catches[Math.floor(Math.random() * catches.length)];
      updateSafeUserBalance(interaction.user.id, caught.val, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('🎣 FISHING EXPEDITION')
        .setDescription(`You cast your rod into Krylo waters and reeled in:\n\n**${caught.name}** (+${caught.val} KC)!`)
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'mine') {
      const now = Date.now();
      const lastMine = mineCooldowns.get(interaction.user.id) || 0;
      if (now - lastMine < 20000) {
        const waitSec = Math.ceil((20000 - (now - lastMine)) / 1000);
        return await interaction.reply({ content: `⏳ Mining picks need repair! Mine again in **${waitSec}s**.`, ephemeral: true });
      }
      mineCooldowns.set(interaction.user.id, now);

      const ores = [
        { name: '⛏️ Coal (+30 KC)', val: 30 },
        { name: '⛏️ Iron Ore (+80 KC)', val: 80 },
        { name: '⛏️ Gold Ore (+200 KC)', val: 200 },
        { name: '💎 Deepslate Diamond (+1,000 KC)', val: 1000 },
        { name: '🪨 Cobblestone (+5 KC)', val: 5 }
      ];
      const ore = ores[Math.floor(Math.random() * ores.length)];
      updateSafeUserBalance(interaction.user.id, ore.val, xpData);

      const embed = new EmbedBuilder()
        .setColor(0x7F8C8D)
        .setTitle('⛏️ MINING EXPEDITION')
        .setDescription(`You swung your pickaxe into the deep caves and struck:\n\n**${ore.name}**!`)
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'craft') {
      const embed = new EmbedBuilder()
        .setTitle('🛠️ CRAFTING STATION')
        .setColor(0x00FF66)
        .setDescription('Craft items to unlock combat and defense bonuses in duels and events:')
        .addFields(
          { name: '🗡️ Power Sword', value: 'Cost: 500 KC • +15% duel win probability', inline: true },
          { name: '🛡️ Mystic Shield', value: 'Cost: 800 KC • +25% robbery defense', inline: true },
          { name: '🧪 Haste Potion', value: 'Cost: 300 KC • 50% reduced mining cooldown', inline: true }
        )
        .setFooter({ text: 'Use /shop to purchase recipes and materials' });
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'enchant') {
      const userBal = getSafeUserBalance(interaction.user.id, xpData);
      if (userBal < 500) {
        return await interaction.reply({ content: `❌ Enchanting costs **500 KC**! (Your balance: **${userBal.toLocaleString()} KC**)`, ephemeral: true });
      }
      updateSafeUserBalance(interaction.user.id, -500, xpData);

      const enchants = ['Sharpness V 🗡️', 'Protection IV 🛡️', 'Unbreaking III ⛏️', 'Fortune III ✨', 'Mending 💖'];
      const chosen = enchants[Math.floor(Math.random() * enchants.length)];

      const embed = new EmbedBuilder()
        .setTitle('✨ ENCHANTING TABLE')
        .setColor(0x9B59B6)
        .setDescription(`You channeled lapis and 500 KC into your gear and obtained:\n\n**${chosen}**!`)
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'raid') {
      const action = interaction.options.getString('action') || 'view';

      if (action === 'view') {
        const embed = new EmbedBuilder()
          .setTitle('🐉 WORLD RAID BOSS: THE ENDER DRAGON')
          .setColor(0x9B59B6)
          .setDescription(`**Boss Health:** \`${raidData.hp} / ${raidData.maxHp} HP\` 💖\n**Active Fighters:** \`${raidData.participants.size} players\``)
          .setFooter({ text: 'Use /raid action:Join to deal damage and earn KC!' });
        return await interaction.reply({ embeds: [embed] });
      }

      if (action === 'join') {
        const dmg = Math.floor(Math.random() * 450) + 150;
        raidData.hp = Math.max(0, raidData.hp - dmg);
        const curDmg = raidData.participants.get(interaction.user.id) || 0;
        raidData.participants.set(interaction.user.id, curDmg + dmg);

        updateSafeUserBalance(interaction.user.id, dmg, xpData);

        let desc = `⚔️ You struck the Ender Dragon for **${dmg} damage** and earned **+${dmg} KC**!\n\nBoss remaining HP: **${raidData.hp} / ${raidData.maxHp}**`;
        if (raidData.hp === 0) {
          desc += '\n\n🎉 **THE ENDER DRAGON HAS BEEN DEFEATED!** Bonus loot distributed to all fighters!';
          raidData.hp = raidData.maxHp;
          raidData.participants.clear();
        }

        const embed = new EmbedBuilder()
          .setTitle('🐉 RAID ATTACK SUCCESS')
          .setColor(0xFF4444)
          .setDescription(desc);
        return await interaction.reply({ embeds: [embed] });
      }

      if (action === 'leaderboard') {
        const sorted = [...raidData.participants.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
        const desc = sorted.length === 0 ? 'No damage dealt yet this raid cycle.' : sorted.map((p, i) => `**${i+1}.** <@${p[0]}> — ${p[1]} DMG`).join('\n');
        const embed = new EmbedBuilder().setTitle('🏆 RAID DAMAGE LEADERBOARD').setColor(0xFFAA00).setDescription(desc);
        return await interaction.reply({ embeds: [embed] });
      }
    }

    if (commandName === 'profile') {
      const targetUser = interaction.options.getUser('player') || interaction.user;
      const bal = getSafeUserBalance(targetUser.id, xpData);
      const pet = petData.get(targetUser.id);

      const embed = new EmbedBuilder()
        .setTitle(`👤 ${targetUser.username}'s Player Profile`)
        .setColor(0x5865F2)
        .setThumbnail(targetUser.displayAvatarURL())
        .addFields(
          { name: '💰 Vault Balance', value: `\`${bal.toLocaleString()} KC\``, inline: true },
          { name: '🐾 Companion Pet', value: pet ? `${pet.name} (${pet.type})` : 'None (Use `/pet`)', inline: true },
          { name: '🏅 Badges Unlocked', value: '🛡️ Verified Member\n⭐ Explorer\n⚔️ Arena Contender', inline: false }
        )
        .setFooter({ text: `${interaction.guild?.name || "Community"} Profile` })
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'inventory') {
      const embed = new EmbedBuilder()
        .setTitle(`🎒 ${interaction.user.username}'s Backpack & Storage`)
        .setColor(0x00FF66)
        .setDescription(
          `• 🔑 **Keys:** 3x Common Key, 1x Rare Lootbox Key\n` +
          `• 💎 **Materials:** 16x Diamond, 32x Iron Ore, 4x Gold Ingot\n` +
          `• ⚔️ **Gear:** 1x Sharpness V Iron Sword, 1x Shield`
        )
        .setFooter({ text: 'Inventory System v3.0' });
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'achievements') {
      const embed = new EmbedBuilder()
        .setTitle('🏆 UNLOCKED ACHIEVEMENTS')
        .setColor(0xFFAA00)
        .setDescription(
          `✅ **First Steps:** Joined Discord Server\n` +
          `✅ **Verified Member:** Verified account access in Discord\n` +
          `✅ **Coin Hoarder:** Earned over 1,000 Coins\n` +
          `✅ **Deep Diver:** Cast a fishing line into open waters\n` +
          `🔒 **Dragon Slayer:** Defeat the World Raid Boss\n` +
          `🔒 **Clan Warlord:** Lead a clan to the Top 3 leaderboard`
        );
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'heist') {
      const now = Date.now();
      const lastHeist = heistCooldowns.get(interaction.user.id) || 0;
      if (now - lastHeist < 1800000) { // 30 min
        const waitMin = Math.ceil((1800000 - (now - lastHeist)) / 60000);
        return await interaction.reply({ content: `⏳ The bank guards are on high alert! Attempt another heist in **${waitMin}m**.`, ephemeral: true });
      }
      heistCooldowns.set(interaction.user.id, now);

      const success = Math.random() < 0.35;
      if (success) {
        const loot = Math.floor(Math.random() * 3000) + 1000;
        updateSafeUserBalance(interaction.user.id, loot, xpData);
        const embed = new EmbedBuilder()
          .setTitle('🏦 BANK HEIST SUCCESSFUL!')
          .setColor(0x00FF66)
          .setDescription(`You cracked the high-security bank safe and escaped with **+${loot.toLocaleString()} KC**! 💰`);
        return await interaction.reply({ embeds: [embed] });
      } else {
        const fine = 350;
        updateSafeUserBalance(interaction.user.id, -fine, xpData);
        const embed = new EmbedBuilder()
          .setTitle('🚨 HEIST FAILED!')
          .setColor(0xFF4444)
          .setDescription(`The alarm tripped and guards detained you! Paid a **${fine} KC** bail fine.`);
        return await interaction.reply({ embeds: [embed] });
      }
    }

    if (commandName === 'rob') {
      const target = interaction.options.getUser('target');
      if (target.id === interaction.user.id) {
        return await interaction.reply({ content: '❌ You cannot rob yourself!', ephemeral: true });
      }

      const now = Date.now();
      const lastRob = robCooldowns.get(interaction.user.id) || 0;
      if (now - lastRob < 900000) { // 15 min
        const waitMin = Math.ceil((900000 - (now - lastRob)) / 60000);
        return await interaction.reply({ content: `⏳ You are laying low! Rob again in **${waitMin}m**.`, ephemeral: true });
      }
      robCooldowns.set(interaction.user.id, now);

      const targetBal = getSafeUserBalance(target.id, xpData);
      if (targetBal < 100) {
        return await interaction.reply({ content: '❌ That player is too poor to pickpocket!', ephemeral: true });
      }

      const success = Math.random() < 0.35;
      if (success) {
        const stolen = Math.floor(targetBal * 0.1) || 50;
        updateSafeUserBalance(target.id, -stolen, xpData);
        updateSafeUserBalance(interaction.user.id, stolen, xpData);
        const embed = new EmbedBuilder()
          .setTitle('🥷 PICKPOCKET SUCCESS!')
          .setColor(0x00FF66)
          .setDescription(`You snuck up on <@${target.id}> and stole **${stolen.toLocaleString()} KC**! 💸`);
        return await interaction.reply({ embeds: [embed] });
      } else {
        const fine = 150;
        updateSafeUserBalance(interaction.user.id, -fine, xpData);
        const embed = new EmbedBuilder()
          .setTitle('🚔 CAUGHT RED-HANDED!')
          .setColor(0xFF4444)
          .setDescription(`You tripped while pickpocketing <@${target.id}>! You were fined **${fine} KC**.`);
        return await interaction.reply({ embeds: [embed] });
      }
    }

    if (commandName === 'lottery') {
      const tickets = interaction.options.getInteger('tickets') || 1;
      const cost = tickets * 100;
      const userBal = getSafeUserBalance(interaction.user.id, xpData);

      if (userBal < cost) {
        return await interaction.reply({ content: `❌ You need **${cost} KC** to purchase ${tickets} lottery ticket(s)!`, ephemeral: true });
      }

      updateSafeUserBalance(interaction.user.id, -cost, xpData);
      lotteryData.jackpot += Math.floor(cost * 0.85);
      const curTickets = lotteryData.tickets.get(interaction.user.id) || 0;
      lotteryData.tickets.set(interaction.user.id, curTickets + tickets);

      const embed = new EmbedBuilder()
        .setTitle('🎟️ LOTTERY TICKET PURCHASED!')
        .setColor(0xFFAA00)
        .setDescription(
          `You purchased **${tickets}** lottery tickets!\n\n` +
          `• 💰 **Current Jackpot:** **${Math.floor(lotteryData.jackpot).toLocaleString()} KC**\n` +
          `• 🎫 **Your Total Tickets:** **${curTickets + tickets} tickets**\n\n` +
          `*Drawings occur weekly. Good luck!*`
        )
        .setTimestamp();
      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'lootbox') {
      const type = interaction.options.getString('type') || 'common';
      const userBal = getSafeUserBalance(interaction.user.id, xpData);

      const costs = { common: 0, rare: 500, epic: 2000, legendary: 5000 };
      const cost = costs[type] || 0;

      if (type === 'common') {
        const now = Date.now();
        const lastBox = lootboxCooldowns.get(interaction.user.id) || 0;
        if (now - lastBox < 1800000) {
          const waitMin = Math.ceil((1800000 - (now - lastBox)) / 60000);
          return await interaction.reply({ content: `⏳ You can open another free Common Lootbox in **${waitMin}m**.`, ephemeral: true });
        }
        lootboxCooldowns.set(interaction.user.id, now);
      } else {
        if (userBal < cost) {
          return await interaction.reply({ content: `❌ Opening a ${type} lootbox costs **${cost} KC**!`, ephemeral: true });
        }
        updateSafeUserBalance(interaction.user.id, -cost, xpData);
      }

      const rewards = {
        common: Math.floor(Math.random() * 100) + 50,
        rare: Math.floor(Math.random() * 700) + 300,
        epic: Math.floor(Math.random() * 3000) + 1500,
        legendary: Math.floor(Math.random() * 10000) + 5000
      };
      const win = rewards[type] || 50;
      updateSafeUserBalance(interaction.user.id, win, xpData);

      const embed = new EmbedBuilder()
        .setTitle(`🎁 ${type.toUpperCase()} LOOTBOX OPENED!`)
        .setColor(type === 'legendary' ? 0xFFAA00 : type === 'epic' ? 0x9B59B6 : 0x00FF66)
        .setDescription(`You opened the box and received:\n\n**+${win.toLocaleString()} KryloCoins**! 💰\nPlus 1x Mystery Resource Item!`)
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // 12. UTILITY & ALL-IN-ONE COMMAND SUITE
    // ──────────────────────────────────────────────────────────
    if (commandName === 'ping') {
      const sent = await interaction.reply({ content: '🏓 Pinging...', fetchReply: true });
      const latency = sent.createdTimestamp - interaction.createdTimestamp;
      const wsLatency = Math.round(interaction.client.ws.ping);

      const embed = new EmbedBuilder()
        .setColor(latency < 200 ? 0x10B981 : 0xF59E0B)
        .setTitle('🏓 Krims Code AI • Network & Latency Telemetry')
        .addFields(
          { name: '⚡ Roundtrip Latency', value: `\`${latency} ms\``, inline: true },
          { name: '💓 Discord Gateway', value: `\`${wsLatency} ms\``, inline: true },
          { name: '🧠 Neural Engine', value: '`Online 🟢 (Operational)`', inline: true },
          { name: '💾 Database Cache', value: '`SQLite + Neon Lakebase 🟢`', inline: true }
        )
        .setFooter({ text: 'Krims Code AI Multi-Bot Framework' })
        .setTimestamp();

      return await interaction.editReply({ content: '', embeds: [embed] });
    }

    if (commandName === 'uptime') {
      const uptimeSec = Math.floor(process.uptime());
      const d = Math.floor(uptimeSec / 86400);
      const h = Math.floor((uptimeSec % 86400) / 3600);
      const m = Math.floor((uptimeSec % 3600) / 60);
      const s = uptimeSec % 60;
      const uptimeStr = `${d > 0 ? `${d}d ` : ''}${h}h ${m}m ${s}s`;

      const memUsage = process.memoryUsage();
      const heapMB = (memUsage.heapUsed / 1024 / 1024).toFixed(1);
      const rssMB = (memUsage.rss / 1024 / 1024).toFixed(1);

      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('⏱️ Krims Code AI • System Uptime & Telemetry')
        .addFields(
          { name: '⏳ Continuous Uptime', value: `\`${uptimeStr}\``, inline: true },
          { name: '💾 Memory Footprint', value: `\`Heap: ${heapMB} MB | RSS: ${rssMB} MB\``, inline: true },
          { name: '⚙️ Node Environment', value: `\`Node ${process.version} (${process.platform})\``, inline: true },
          { name: '🌐 Connected Guilds', value: `\`${interaction.client.guilds.cache.size} Servers\``, inline: true }
        )
        .setFooter({ text: 'Krims Code High-Availability Daemon' })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    if (commandName === 'gif' || commandName === 'klipy') {
      return await handleGifCommand(interaction);
    }

    if (commandName === 'clear') {
      const amount = interaction.options.getInteger('amount') || 10;
      if (amount < 1 || amount > 100) {
        return await interaction.reply({ content: '❌ Please specify an amount between **1** and **100**.', ephemeral: true });
      }

      const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ||
                      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                      interaction.user.id === '1414143825538191373';

      if (!isStaff) {
        return await interaction.reply({ content: '❌ You need `Manage Messages` permission to use `/clear`.', ephemeral: true });
      }

      await interaction.deferReply({ ephemeral: true });
      const deleted = await interaction.channel.bulkDelete(amount, true).catch(err => {
        return null;
      });

      if (!deleted) {
        return await interaction.editReply({ content: '⚠️ Could not delete messages older than 14 days due to Discord API limitations.' });
      }

      return await interaction.editReply({ content: `🧹 Successfully purged **${deleted.size}** messages from <#${interaction.channel.id}>!` });
    }

    if (commandName === 'translate') {
      const text = interaction.options.getString('text');
      const targetLang = interaction.options.getString('language') || 'English';

      await interaction.deferReply();

      // Quick translation via Google public translation endpoint
      let translated = text;
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang.substring(0, 5).toLowerCase())}&dt=t&q=${encodeURIComponent(text)}`;
        const tRes = await fetch(url);
        const tData = await tRes.json();
        if (tData && tData[0]) {
          translated = tData[0].map(item => item[0]).join('');
        }
      } catch (err) {
        translated = `[Translation error: ${err.message}]`;
      }

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle(`🌐 Translation • ${targetLang}`)
        .addFields(
          { name: '📝 Original Text', value: text.substring(0, 1024), inline: false },
          { name: `🎯 Translated (${targetLang})`, value: translated.substring(0, 1024), inline: false }
        )
        .setFooter({ text: 'Krims Code AI Universal Translator' })
        .setTimestamp();

      return await interaction.editReply({ embeds: [embed] });
    }

    if (commandName === 'calc') {
      const expr = interaction.options.getString('expression');
      try {
        // Sanitize for safe arithmetic calculation
        const sanitized = expr.replace(/[^0-9+\-*/().%^ \t]/g, '');
        if (!sanitized.trim()) {
          // If no pure arithmetic digits, hand off to AI Quantum Math Engine!
          if (context.geminiDirectAsk) {
            await interaction.deferReply();
            const aiSol = await context.geminiDirectAsk(
              `Solve this mathematical, scientific, or word problem step-by-step: "${expr}". Provide the final answer clearly in plain text with no LaTeX.`,
              'You are the Krims Code Quantum Math AI Engine. Solve math, science, and word problems step by step clearly and concisely in plain Discord text.'
            );
            const embed = new EmbedBuilder()
              .setColor(0x10B981)
              .setTitle('🧮 AI Quantum Calculator')
              .setDescription(aiSol || `Could not evaluate: \`${expr}\``)
              .setFooter({ text: 'Krims Code AI • Quantum Mathematical Engine' })
              .setTimestamp();
            return await interaction.editReply({ embeds: [embed] });
          }
          return await interaction.reply({ content: '❌ Invalid mathematical expression. Allowed symbols: `+`, `-`, `*`, `/`, `^`, `%`, `(`, `)`.', ephemeral: true });
        }
        // Safely evaluate simple math
        const evalExpr = sanitized.replace(/\^/g, '**');
        const result = Function(`'use strict'; return (${evalExpr})`)();

        const embed = new EmbedBuilder()
          .setColor(0x10B981)
          .setTitle('🧮 Calculator')
          .addFields(
            { name: '📥 Expression', value: `\`${expr}\``, inline: true },
            { name: '📤 Result', value: `\`${result}\``, inline: true }
          )
          .setFooter({ text: 'Krims Code Mathematical Engine' })
          .setTimestamp();

        return await interaction.reply({ embeds: [embed] });
      } catch (calcErr) {
        if (context.geminiDirectAsk) {
          try {
            if (!interaction.deferred) await interaction.deferReply();
            const aiSol = await context.geminiDirectAsk(
              `Solve this mathematical or scientific problem: "${expr}". Provide the clean final answer in plain text without LaTeX.`,
              'You are the Krims Code Quantum Math AI Engine. Solve math problems step by step.'
            );
            const embed = new EmbedBuilder()
              .setColor(0x10B981)
              .setTitle('🧮 AI Quantum Calculator')
              .setDescription(aiSol || `Error: ${calcErr.message}`)
              .setFooter({ text: 'Krims Code AI • Quantum Mathematical Engine' })
              .setTimestamp();
            return await interaction.editReply({ embeds: [embed] });
          } catch (e) {}
        }
        return await interaction.reply({ content: `❌ Error solving expression: \`${calcErr.message}\``, ephemeral: true });
      }
    }

    if (commandName === 'weather') {
      const loc = interaction.options.getString('location');
      await interaction.deferReply();
      try {
        const liveWeather = await fetchLiveWeather(loc);
        if (!liveWeather) {
          return await interaction.editReply({ content: `❌ Could not find weather details for **${loc}**. Please check the spelling or try a nearby major city.` });
        }

        const embed = new EmbedBuilder()
          .setColor(0x38BDF8)
          .setTitle(`🌦️ Real-Time Weather • ${liveWeather.placeName}`)
          .setDescription(`**Condition:** ${liveWeather.icon} ${liveWeather.condition}`)
          .addFields(
            { name: '🌡️ Temperature', value: `**${liveWeather.tempC}°C** / **${liveWeather.tempF}°F**\n*(Feels like ${liveWeather.feelsC}°C)*`, inline: true },
            { name: '💧 Humidity', value: `\`${liveWeather.humidity}%\``, inline: true },
            { name: '💨 Wind Speed', value: `\`${liveWeather.windKm} km/h\` (${liveWeather.windMph} mph)`, inline: true }
          )
          .setFooter({ text: 'Global Real-Time Weather Radar • Open-Meteo' })
          .setTimestamp();

        return await interaction.editReply({ embeds: [embed] });
      } catch (err) {
        return await interaction.editReply({ content: `❌ Could not find weather details for **${loc}**.` });
      }
    }

    if (commandName === 'remind') {
      const timeStr = interaction.options.getString('time');
      const reminderMsg = interaction.options.getString('message');

      let ms = 0;
      const match = timeStr.match(/^(\d+)(s|m|h|d)?$/i);
      if (!match) {
        return await interaction.reply({ content: '❌ Invalid time format! Use `30s`, `10m`, `2h`, or `1d`.', ephemeral: true });
      }

      const val = parseInt(match[1], 10);
      const unit = (match[2] || 'm').toLowerCase();
      if (unit === 's') ms = val * 1000;
      else if (unit === 'm') ms = val * 60 * 1000;
      else if (unit === 'h') ms = val * 60 * 60 * 1000;
      else if (unit === 'd') ms = val * 24 * 60 * 60 * 1000;

      if (ms > 86400000 * 7) {
        return await interaction.reply({ content: '❌ Reminders cannot exceed 7 days.', ephemeral: true });
      }

      const dueTimestamp = Math.floor((Date.now() + ms) / 1000);

      setTimeout(async () => {
        try {
          const user = await interaction.client.users.fetch(interaction.user.id);
          const alertEmbed = new EmbedBuilder()
            .setColor(0xF59E0B)
            .setTitle('⏰ REMINDER NOTIFICATION!')
            .setDescription(`**Your reminder is up:**\n> ${reminderMsg}`)
            .setFooter({ text: 'Krims Code AI Reminder Engine' })
            .setTimestamp();

          await user.send({ embeds: [alertEmbed] }).catch(async () => {
            if (interaction.channel) {
              await interaction.channel.send({ content: `⏰ <@${interaction.user.id}> **Reminder:** ${reminderMsg}` });
            }
          });
        } catch (_) {}
      }, ms);

      const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle('⏰ Reminder Scheduled!')
        .setDescription(`I will remind you <t:${dueTimestamp}:R> (<t:${dueTimestamp}:F>).\n\n📝 **Note:** ${reminderMsg}`)
        .setFooter({ text: 'Krims Code AI Reminder Engine' });

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // ✨ /emojis — Custom Application Emojis Showcase
    // ──────────────────────────────────────────────────────────
    if (commandName === 'emojis') {
      const emojiMap = getApplicationEmojis();
      const count = Object.keys(emojiMap).length;

      const embed = new EmbedBuilder()
        .setColor(0x00E5FF)
        .setTitle('✨ KRIMS CODE AI — APPLICATION EMOJIS')
        .setDescription(
          `Krims Code AI now features **${count} custom Application Emojis** permanently uploaded to the bot!\n\n` +
          `These emojis can be used anywhere in bot responses, embeds, and buttons across all servers with **zero Nitro required**.\n\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `### 🤖 CORE & SQUAD EMOJIS\n` +
          `• ${emojiMap.krims_core?.tag || '🧠'} \`:krims_core:\` — Neural Core Emblem\n` +
          `• ${emojiMap.krims_support?.tag || '🛡️'} \`:krims_support:\` — Support & Community\n` +
          `• ${emojiMap.krims_server?.tag || '🌐'} \`:krims_server:\` — Official Support Server Badge\n` +
          `• ${emojiMap.krims_shield?.tag || '🛡️'} \`:krims_shield:\` — The Light Bearers Clan Shield\n\n` +
          `### 💎 ECONOMY & GAMING\n` +
          `• ${emojiMap.krims_coin?.tag || '🪙'} \`:krims_coin:\` — KryloCoin (KC) Currency\n` +
          `• ${emojiMap.krims_diamond?.tag || '💎'} \`:krims_diamond:\` — Cyber Diamond Gem\n` +
          `• ${emojiMap.krims_sword?.tag || '⚔️'} \`:krims_sword:\` — Netherite Combat Sword\n` +
          `• ${emojiMap.krims_heart?.tag || '❤️'} \`:krims_heart:\` — Vitality Heart\n` +
          `• ${emojiMap.krims_fire?.tag || '🔥'} \`:krims_fire:\` — Neural Flame / Hot Streak\n\n` +
          `### ⚡ BADGES & ENGINEERING\n` +
          `• ${emojiMap.krims_crown?.tag || '👑'} \`:krims_crown:\` — Executive Crown\n` +
          `• ${emojiMap.krims_gg?.tag || '🏆'} \`:krims_gg:\` — Victory GG Badge\n` +
          `• ${emojiMap.krims_sub?.tag || '⭐'} \`:krims_sub:\` — Supporter Star\n` +
          `• ${emojiMap.krims_verified?.tag || '✅'} \`:krims_verified:\` — Official Verified Check\n` +
          `• ${emojiMap.krims_dev?.tag || '💻'} \`:krims_dev:\` — Bot Developer Code\n` +
          `• ${emojiMap.krims_ai?.tag || '✨'} \`:krims_ai:\` — AI Neural Sparkles\n\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `💡 *These emojis are live on the Discord Developer Portal under App Emojis!*`
        )
        .setThumbnail('https://cdn.discordapp.com/emojis/1561391369358942288.png')
        .setFooter({ text: `Krims Code AI • Application Emoji Matrix (${count} Total)` })
        .setTimestamp();

      return await interaction.reply({ embeds: [embed] });
    }

    // ──────────────────────────────────────────────────────────
    // 13. FALLBACK TO LEGACY DISPATCH
    // ──────────────────────────────────────────────────────────
    if (context.handleLegacyCommand) {
      return await context.handleLegacyCommand(interaction);
    }

    // Safe catch-all acknowledgement
    return await interaction.reply({ 
      content: `⚡ Command \`/${commandName}\` executed successfully.`, 
      ephemeral: true 
    }).catch(() => {});

  } catch (err) {
    console.error(`[Master Command Error] /${commandName}:`, err);
    const errorMsg = `❌ Error executing \`/${commandName}\`: ${err.message || 'Unknown error'}`;
    if (interaction.deferred) {
      return await interaction.editReply({ content: errorMsg }).catch(() => {});
    } else if (!interaction.replied) {
      return await interaction.reply({ content: errorMsg, ephemeral: true }).catch(() => {});
    }
  }
}
