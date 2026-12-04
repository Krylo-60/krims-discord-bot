/**
 * ✨ The Light Bearers (TLB) Elite Welcome Card Engine
 * Generates dynamic, dual-phase welcome cards:
 *   - Phase 1: On member join -> Displays Discord handle, member #, and "⏳ PENDING MINECRAFT IGN"
 *   - Phase 2: On IGN drop in #📋・𝖱oster -> Live-edits the original welcome message with 3D skin head & "✅ VERIFIED SMP ROSTER"
 */

import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { AttachmentBuilder, EmbedBuilder } from 'discord.js';
import db from '../databaseEngine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.dirname(__dirname);

// Initialize Welcome Cards DB Table
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS member_welcome_cards (
      user_id TEXT,
      guild_id TEXT,
      message_id TEXT,
      channel_id TEXT,
      member_count INTEGER,
      minecraft_ign TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME,
      PRIMARY KEY (user_id, guild_id)
    );
  `);
} catch (e) {
  console.warn('[WelcomeCardEngine] DB init notice:', e.message);
}

export const HALF_LIFES_GUILD_ID = '1557852594242719775';
export const HALF_LIFES_WELCOME_CHANNEL_ID = '1557863777070743693'; // 👋・𝖶elcome
export const HALF_LIFES_ROSTER_CHANNEL_ID = '1557858900806738050';  // 📋・𝖱oster
export const HALF_LIFES_CREED_CHANNEL_ID = '1557855862146465922';   // 📜・𝖱ules
export const HALF_LIFES_ROLES_CHANNEL_ID = '1559251032465219587';   // 🏷️・𝖱oles
export const HALF_LIFES_TEAM_CHAT_CHANNEL_ID = '1557855867897127054'; // 💬・𝖳eam-𝖢hat

export const KRYLOSMP_GUILD_ID = '1538225337048236082';
export const KRYLOSMP_WELCOME_CHANNEL_ID = '1542646201684467885'; // #👋・welcome
export const KRYLOSMP_VERIFY_CHANNEL_ID = '1542646204658090054';  // #✅・verify
export const KRYLOSMP_RULES_CHANNEL_ID = '1542646197100224552';   // #📌・rules
export const KRYLOSMP_GENERAL_CHANNEL_ID = '1542646245028401253'; // #💬・general-chat

function sanitizeCardText(text, fallback = 'Server') {
  const cleaned = String(text || '')
    .normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Use AI to shorten long/numbered/edgy usernames into a short (<= 10 chars),
 * family-friendly display name ONLY for the welcome card graphic.
 */
async function formatCardDisplayName(rawUsername) {
  const clean = sanitizeCardText(rawUsername, 'Friend');
  const needsShortening = clean.length > 9 || /\d{3,}$/.test(clean) || /[^a-zA-Z0-9]/.test(clean);
  if (!needsShortening) return clean;

  const heuristicShort = () => {
    const stripped = clean.replace(/[_\-.]+/g, ' ').replace(/\d{2,}$/g, '').trim().split(/\s+/)[0] || clean;
    const alpha = stripped.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
    return alpha || 'Friend';
  };

  const prompt =
    `Shorten this Discord username into a friendly, family-safe nickname of at most 10 ASCII letters/digits ` +
    `(no spaces, no profanity, no inappropriate words, no trailing random numbers). ` +
    `Examples: "felix044507" -> "Felix", "xX_DarkShadow_99_Xx" -> "Shadow", "BadWord123" -> "Friend". ` +
    `Reply with ONLY the single short name.\nUsername: "${clean}"`;

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_2 || process.env.GOOGLE_API_KEY;
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 16, temperature: 0.2 }
          }),
          signal: AbortSignal.timeout(3500)
        }
      );
      if (res.ok) {
        const data = await res.json();
        const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const safe = aiText.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
        if (safe.length >= 2) return safe;
      }
    } catch {}
  }

  const groqKey = process.env.GROQ_API_KEY || process.env.GROQ_API_KEY_2;
  if (groqKey) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 16,
          temperature: 0.2
        }),
        signal: AbortSignal.timeout(3500)
      });
      if (res.ok) {
        const data = await res.json();
        const aiText = data?.choices?.[0]?.message?.content || '';
        const safe = aiText.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
        if (safe.length >= 2) return safe;
      }
    } catch {}
  }

  return heuristicShort();
}

/**
 * Render the high-resolution welcome card via the Python Pillow generator
 */
export async function renderWelcomeCard({
  avatarUrl,
  mcHeadUrl = '',
  username,
  memberCount = 1,
  serverName = "KRIMS CODE",
  phase = 1,
  heading = null,
  subtext = null,
  theme = 'cyber-cyan'
}) {
  const scriptPath = path.join(rootDir, 'scripts', 'generate_welcome_card.py');
  const tempOut = path.join(rootDir, 'data', `welcome_card_${Date.now()}_${Math.floor(Math.random() * 10000)}.png`);
  
  if (!fs.existsSync(path.dirname(tempOut))) {
    fs.mkdirSync(path.dirname(tempOut), { recursive: true });
  }

  const cardUsername = await formatCardDisplayName(username);
  const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
  const args = [
    scriptPath,
    '--avatar', avatarUrl,
    '--username', cardUsername,
    '--member_count', String(memberCount),
    '--server_name', sanitizeCardText(serverName, 'KRIMS CODE'),
    '--phase', String(phase),
    '--theme', theme || 'cyber-cyan',
    '--out', tempOut
  ];

  if (heading) {
    args.push('--heading', heading);
  }
  if (subtext) {
    args.push('--subtext', subtext);
  }

  if (mcHeadUrl) {
    args.push('--mc_head', mcHeadUrl);
  }

  return new Promise((resolve, reject) => {
    const proc = spawn(pythonCmd, args);
    let stderr = '';

    proc.stderr.on('data', data => {
      stderr += data.toString();
    });

    proc.on('close', code => {
      if (code !== 0 || !fs.existsSync(tempOut)) {
        console.error(`[WelcomeCardEngine] Python card generator failed (code ${code}):`, stderr);
        return resolve(null);
      }

      try {
        const buffer = fs.readFileSync(tempOut);
        fs.unlink(tempOut, () => {});
        resolve(buffer);
      } catch (err) {
        console.error('[WelcomeCardEngine] Failed to read card buffer:', err);
        resolve(null);
      }
    });

    proc.on('error', err => {
      console.error('[WelcomeCardEngine] Could not spawn Python:', err);
      resolve(null);
    });
  });
}

/**
 * Render the original Krims Code Aura HUD Welcome Card for free servers & Support Hub
 */
export async function renderKrimsAuraWelcomeCard({
  avatarUrl,
  username,
  memberCount = 1,
  serverName = 'Krims Code'
}) {
  const scriptPath = path.join(rootDir, 'scripts', 'generate_krims_aura_welcome.py');
  const tempOut = path.join(rootDir, 'data', `krims_aura_welcome_${Date.now()}_${Math.floor(Math.random() * 10000)}.png`);

  if (!fs.existsSync(path.dirname(tempOut))) {
    fs.mkdirSync(path.dirname(tempOut), { recursive: true });
  }

  const cardUsername = await formatCardDisplayName(username);
  const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
  const args = [
    scriptPath,
    '--avatar', avatarUrl || '',
    '--username', cardUsername,
    '--member_count', String(memberCount),
    '--server_name', sanitizeCardText(serverName, 'Krims Code'),
    '--out', tempOut
  ];

  return new Promise((resolve) => {
    const proc = spawn(pythonCmd, args);
    let stderr = '';
    proc.stderr.on('data', data => { stderr += data.toString(); });
    proc.on('close', code => {
      if (code !== 0 || !fs.existsSync(tempOut)) {
        console.error(`[KrimsAuraWelcome] Python generator failed (code ${code}):`, stderr);
        return resolve(null);
      }
      try {
        const buffer = fs.readFileSync(tempOut);
        fs.unlink(tempOut, () => {});
        resolve(buffer);
      } catch (err) {
        console.error('[KrimsAuraWelcome] Failed to read buffer:', err);
        resolve(null);
      }
    });
    proc.on('error', err => {
      console.error('[KrimsAuraWelcome] Could not spawn Python:', err);
      resolve(null);
    });
  });
}

/**
 * Handle new operative join: Post Phase 1 Welcome Card
 */
export async function handleGuildMemberAddWelcome(member) {
  const isTLB = member.guild.id === HALF_LIFES_GUILD_ID;
  const isKrylo = member.guild.id === KRYLOSMP_GUILD_ID;
  if (!isTLB && !isKrylo) return;

  try {
    const welcomeChannelId = isKrylo ? KRYLOSMP_WELCOME_CHANNEL_ID : HALF_LIFES_WELCOME_CHANNEL_ID;
    const welcomeCh = member.guild.channels.cache.get(welcomeChannelId) ||
                      member.guild.channels.cache.find(c => c.name.includes('welcome'));
    if (!welcomeCh) return;

    const memberCount = member.guild.memberCount;
    const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });

    console.log(`[WelcomeCardEngine] Rendering Phase 1 Welcome Card for @${member.user.username} in ${member.guild.name}...`);
    const cardBuffer = await renderWelcomeCard({
      avatarUrl,
      username: member.user.username,
      memberCount,
      serverName: isKrylo ? "KryloSMP" : "THE LIGHT BEARERS",
      phase: 1,
      theme: isKrylo ? 'ksmp' : 'tlb'
    });

    let embed;
    let messageContent;

    if (isKrylo) {
      embed = new EmbedBuilder()
        .setColor(0x00F2FF)
        .setTitle('⚔️ NEW SURVIVOR JOINED — KRYLOSMP')
        .setDescription(
          `Welcome <@${member.id}> to **KryloSMP: Season 1 Survival**! 💎⚡\n\n` +
          `• 📌 **Read the Server Rules:** <#${KRYLOSMP_RULES_CHANNEL_ID}>\n` +
          `• ✅ **Link Minecraft IGN in** <#${KRYLOSMP_VERIFY_CHANNEL_ID}> to verify your account & unlock full chat!\n` +
          `• 💬 **Chat with the community in** <#${KRYLOSMP_GENERAL_CHANNEL_ID}>`
        )
        .setFooter({ text: `⚔️ KryloSMP Official Network • Survivor #${memberCount} [UNVERIFIED]` })
        .setTimestamp();
      messageContent = `⚡ Welcome to the server, <@${member.id}>! Verify your Minecraft IGN in <#${KRYLOSMP_VERIFY_CHANNEL_ID}> to unlock full access.`;
    } else {
      embed = new EmbedBuilder()
        .setColor(0xFFD700)
        .setTitle('✨ NEW GUARDIAN DEPLOYED — THE LIGHT BEARERS')
        .setDescription(
          `Welcome <@${member.id}> to **The Light Bearers**! 🛡️✨\n\n` +
          `• 📜 **Read Guild Creed & Rules:** <#${HALF_LIFES_CREED_CHANNEL_ID}>\n` +
          `• 📋 **Drop your Minecraft IGN in** <#${HALF_LIFES_ROSTER_CHANNEL_ID}> to verify your roster card & unlock your 3D skin badge!\n` +
          `• 🎨 **Pick your chat color & specialty in** <#${HALF_LIFES_ROLES_CHANNEL_ID}>\n` +
          `• 💬 **Introduce yourself in** <#${HALF_LIFES_TEAM_CHAT_CHANNEL_ID}>`
        )
        .setFooter({ text: `✨ CO-LEADER: KryloMCYT • 👑 LEADER: Jonesy / st1LLkill3r • Guardian #${memberCount}` })
        .setTimestamp();
      messageContent = `✨ Welcome to the light, <@${member.id}>! Stand together as The Light Bearers.`;
    }

    let sentMsg;
    if (cardBuffer) {
      const attachment = new AttachmentBuilder(cardBuffer, { name: 'welcome_card.png' });
      embed.setImage('attachment://welcome_card.png');
      sentMsg = await welcomeCh.send({
        content: messageContent,
        embeds: [embed],
        files: [attachment]
      });
    } else {
      sentMsg = await welcomeCh.send({
        content: messageContent,
        embeds: [embed]
      });
    }

    if (sentMsg) {
      db.prepare(`
        INSERT INTO member_welcome_cards (user_id, guild_id, message_id, channel_id, member_count)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, guild_id) DO UPDATE SET
          message_id = excluded.message_id,
          channel_id = excluded.channel_id,
          member_count = excluded.member_count,
          updated_at = CURRENT_TIMESTAMP
      `).run(member.id, member.guild.id, sentMsg.id, welcomeCh.id, memberCount);
      console.log(`[WelcomeCardEngine] ✅ Phase 1 Card posted and recorded (Message ID: ${sentMsg.id})`);
    }
  } catch (err) {
    console.error('[WelcomeCardEngine] Error in handleGuildMemberAddWelcome:', err);
  }
}

/**
 * Handle Minecraft IGN verification: Edit original Welcome Card to Phase 2
 */
export async function handleRosterIgnWelcomeUpdate(guild, userId, ign) {
  const isTLB = guild.id === HALF_LIFES_GUILD_ID;
  const isKrylo = guild.id === KRYLOSMP_GUILD_ID;
  if (!isTLB && !isKrylo) return;

  try {
    const record = db.prepare(`
      SELECT * FROM member_welcome_cards
      WHERE user_id = ? AND guild_id = ?
    `).get(userId, guild.id);

    const welcomeChannelId = isKrylo ? KRYLOSMP_WELCOME_CHANNEL_ID : HALF_LIFES_WELCOME_CHANNEL_ID;
    const welcomeCh = await guild.channels.fetch(welcomeChannelId).catch(() => null) ||
                      guild.channels.cache.find(c => c.name.includes('welcome'));
    if (!welcomeCh) {
      console.warn('[WelcomeCardEngine] Welcome channel not found');
      return;
    }

    const member = await guild.members.fetch(userId).catch(() => null);
    const memberCount = record ? record.member_count : guild.memberCount;
    const avatarUrl = member ? member.user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }) : 'https://cdn.discordapp.com/embed/avatars/0.png';
    const mcHeadUrl = `https://mc-heads.net/avatar/${ign}/128.png`;

    console.log(`[WelcomeCardEngine] Rendering Phase 2 Verified Card for ${ign} in ${guild.name}...`);
    const cardBuffer = await renderWelcomeCard({
      avatarUrl,
      mcHeadUrl,
      username: `${ign}`,
      memberCount,
      serverName: isKrylo ? "KryloSMP" : "THE LIGHT BEARERS",
      phase: 2,
      theme: isKrylo ? 'ksmp' : 'tlb'
    });

    if (!cardBuffer) {
      console.warn('[WelcomeCardEngine] Failed to render Phase 2 buffer');
      return;
    }

    const attachment = new AttachmentBuilder(cardBuffer, { name: 'welcome_card_verified.png' });
    let embed;
    let editMessageContent;

    if (isKrylo) {
      embed = new EmbedBuilder()
        .setColor(0x00F2FF)
        .setTitle('✅ SURVIVOR VERIFIED & LINKED — KRYLOSMP')
        .setDescription(
          `<@${userId}> has officially linked Minecraft IGN **\`${ign}\`**! ⚔️💎\n\n` +
          `• 🏷️ **Verified In-Game Name:** \`${ign}\`\n` +
          `• 🌐 **SMP Status:** Official Verified Survivor\n` +
          `• 💬 **General Chat:** <#${KRYLOSMP_GENERAL_CHANNEL_ID}>\n` +
          `• ⚔️ **All KryloSMP community channels unlocked!**`
        )
        .setImage('attachment://welcome_card_verified.png')
        .setFooter({ text: `⚔️ KryloSMP Official Network • Survivor #${memberCount} [VERIFIED]` })
        .setTimestamp();
      editMessageContent = `✅ **Survivor Verified:** <@${userId}> is officially verified as **\`${ign}\`**! Welcome to KryloSMP!`;
    } else {
      embed = new EmbedBuilder()
        .setColor(0xFFD700)
        .setTitle('✅ GUARDIAN VERIFIED & ROSTER DEPLOYED')
        .setDescription(
          `<@${userId}> has officially linked Minecraft IGN **\`${ign}\`**! ✨🛡️\n\n` +
          `• 🏷️ **Verified In-Game Name:** \`${ign}\`\n` +
          `• 🌐 **SMP Status:** Active Light Bearer Guardian\n` +
          `• 💬 **Guild Chat:** <#${HALF_LIFES_TEAM_CHAT_CHANNEL_ID}>\n` +
          `• ✨ **All sanctuary communications & project channels unlocked!**`
        )
        .setImage('attachment://welcome_card_verified.png')
        .setFooter({ text: `✨ CO-LEADER: KryloMCYT • 👑 LEADER: Jonesy / st1LLkill3r • Guardian #${memberCount} [VERIFIED]` })
        .setTimestamp();
      editMessageContent = `✨ **Guardian Roster Updated:** <@${userId}> is officially verified as **\`${ign}\`**!`;
    }

    if (record && record.message_id) {
      try {
        const targetMsg = await welcomeCh.messages.fetch(record.message_id).catch(() => null);
        if (targetMsg) {
          await targetMsg.edit({
            content: editMessageContent,
            embeds: [embed],
            files: [attachment]
          });
          console.log(`[WelcomeCardEngine] ✅ Live-edited original welcome message ${record.message_id} to Phase 2 for ${ign}!`);
          
          db.prepare(`
            UPDATE member_welcome_cards
            SET minecraft_ign = ?, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ? AND guild_id = ?
          `).run(ign, userId, guild.id);
          return;
        }
      } catch (editErr) {
        console.warn('[WelcomeCardEngine] Could not edit original message, sending verification card instead:', editErr.message);
      }
    }

    // If no prior message was recorded, send verification confirmation in welcome channel
    const sent = await welcomeCh.send({
      content: editMessageContent,
      embeds: [embed],
      files: [attachment]
    });

    db.prepare(`
      INSERT INTO member_welcome_cards (user_id, guild_id, message_id, channel_id, member_count, minecraft_ign)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, guild_id) DO UPDATE SET
        message_id = excluded.message_id,
        channel_id = excluded.channel_id,
        minecraft_ign = excluded.minecraft_ign,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, guild.id, sent.id, welcomeCh.id, memberCount, ign);

  } catch (err) {
    console.error('[WelcomeCardEngine] Error in handleRosterIgnWelcomeUpdate:', err);
  }
}
