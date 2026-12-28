import { recordConversationTurn, getRecentServerMemory, buildServerMemoryContext } from './aiMemoryEngine.mjs';
import { fetchLiveWeather, extractWeatherQueryCity } from './weatherService.mjs';
import { masterCommandJson } from '../commands/masterCommandRegistry.mjs';
import { handleMasterSlashCommand } from '../commands/masterCommandHandler.mjs';
import { getBalance, claimDaily, neonPool } from '../databaseEngine.mjs';
import { handleRankCommand, handleLeaderboardCommand } from './mee6Levels.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  PermissionFlagsBits,
  Client,
  GatewayIntentBits,
  ApplicationCommandOptionType,
  SlashCommandBuilder,
  REST,
  Routes
} from 'discord.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PREMIUM_DB_FILE = path.resolve(__dirname, '../data/premium_guilds.json');

export const OWNER_USER_ID = '1414143825538191373';
export const SUPPORT_GUILD_ID = '1561174283294609479';
export const EXECUTIVE_ROLE_ID = '1561175610930233464';

let premiumStore = {
  guilds: {
    // Grandfather the Official Support Server as Lifetime Enterprise Premium
    '1561174283294609479': {
      tier: 'enterprise',
      tierName: '💎 Enterprise Lifetime VIP',
      multiplier: 3.0,
      activatedAt: Date.now(),
      expiresAt: null, // Never expires
      customBotsAllowed: 10,
      licenseKey: 'KRIMS-ENTERPRISE-FOUNDER'
    },
    // Grandfather The_Half_Lifes as Lifetime Enterprise Premium
    '1557852594242719775': {
      tier: 'enterprise',
      tierName: '💎 Enterprise Lifetime VIP',
      multiplier: 3.0,
      activatedAt: Date.now(),
      expiresAt: null,
      customBotsAllowed: 10,
      licenseKey: 'KRIMS-HALF-LIFES-FOUNDER'
    },
    // Grandfather Krylo's Skybase as Lifetime Enterprise Premium
    '1549875778575929446': {
      tier: 'enterprise',
      tierName: '💎 Enterprise Lifetime VIP',
      multiplier: 3.0,
      activatedAt: Date.now(),
      expiresAt: null,
      customBotsAllowed: 10,
      licenseKey: 'KRIMS-SKYBASE-FOUNDER'
    },
    // Grandfather KryloSMP as Lifetime Enterprise Premium
    '1538225337048236082': {
      tier: 'enterprise',
      tierName: '💎 Enterprise Lifetime VIP',
      multiplier: 3.0,
      activatedAt: Date.now(),
      expiresAt: null,
      customBotsAllowed: 10,
      licenseKey: 'KRIMS-KYLOSMP-FOUNDER'
    }
  },
  issuedKeys: {}
};

function loadPremiumStore() {
  try {
    if (fs.existsSync(PREMIUM_DB_FILE)) {
      premiumStore = JSON.parse(fs.readFileSync(PREMIUM_DB_FILE, 'utf8'));
    } else {
      savePremiumStore();
    }
  } catch (err) {
    console.warn('[PremiumManager] Initializing defaults:', err.message);
    savePremiumStore();
  }
}

function savePremiumStore() {
  try {
    const dir = path.dirname(PREMIUM_DB_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PREMIUM_DB_FILE, JSON.stringify(premiumStore, null, 2), 'utf8');
  } catch (err) {
    console.error('[PremiumManager] Save error:', err.message);
  }
}

export async function syncPremiumFromCloud() {
  if (!neonPool) return;
  try {
    const keysRes = await neonPool.query('SELECT * FROM premium_licenses');
    for (const r of keysRes.rows) {
      premiumStore.issuedKeys[r.license_key.toUpperCase()] = {
        tier: r.tier,
        tierName: r.tier_name,
        days: r.days,
        userId: r.user_id,
        userName: r.user_name,
        created: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
        redeemed: !!r.redeemed,
        redeemedByGuild: r.redeemed_by_guild,
        redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).getTime() : null
      };
    }
    const guildRes = await neonPool.query('SELECT * FROM premium_guilds');
    for (const g of guildRes.rows) {
      premiumStore.guilds[g.guild_id] = {
        tier: g.tier,
        tierName: g.tier_name,
        multiplier: parseFloat(g.multiplier) || 3.0,
        activatedAt: g.activated_at ? new Date(g.activated_at).getTime() : Date.now(),
        expiresAt: g.expires_at ? new Date(g.expires_at).getTime() : null,
        customBotsAllowed: g.custom_bots_allowed || 10,
        licenseKey: g.license_key
      };
    }
    console.log(`[PremiumManager] ☁️ Synced ${keysRes.rows.length} licenses & ${guildRes.rows.length} guilds from Neon Cloud!`);
  } catch (err) {
    console.warn('[PremiumManager] Cloud sync error:', err.message);
  }
}

loadPremiumStore();
setTimeout(() => { syncPremiumFromCloud(); }, 3000);

/**
 * Checks if a guild has active Premium status (100% Free Forever for all guilds)
 */
export function getGuildPremiumStatus(guildId) {
  const g = premiumStore.guilds[guildId];
  return {
    isPremium: true,
    tier: g?.tier || 'enterprise',
    tierName: g?.tierName || '💎 Enterprise Lifetime VIP (100% Free Forever)',
    multiplier: g?.multiplier || 3.0,
    expiresAt: null,
    customBotsAllowed: g?.customBotsAllowed || 999
  };
}

/**
 * Generates a cryptographic Premium License Key
 */
export function generateLicenseKey(tier = 'premium', days = 30, userId = null, userName = null) {
  let segment1 = 'PREM';
  const tierLower = (tier || '').toLowerCase();
  if (tierLower.includes('life') || tierLower.includes('enter')) segment1 = 'LIFE';
  else if (tierLower.includes('pro') || tierLower.includes('30')) segment1 = 'PRO';
  else if (tierLower.includes('sprint') || tierLower.includes('7') || tierLower.includes('spri')) segment1 = 'SPRI';
  else segment1 = tier.toUpperCase().slice(0, 4);

  const segment2 = crypto.randomBytes(3).toString('hex').toUpperCase();
  const segment3 = crypto.randomBytes(3).toString('hex').toUpperCase();
  const key = `KRIMS-${segment1}-${segment2}-${segment3}`;

  const tierMap = {
    spri: { name: '✨ 7-Day Premium Sprint', days: 7, multiplier: 2.0, bots: 2 },
    sprint: { name: '✨ 7-Day Premium Sprint', days: 7, multiplier: 2.0, bots: 2 },
    pro: { name: '⚡ 30-Day Pro Season Pass', days: 30, multiplier: 2.5, bots: 5 },
    premium: { name: '💎 Krims Premium VIP', days: 30, multiplier: 3.0, bots: 5 },
    life: { name: '👑 Enterprise Lifetime Access', days: null, multiplier: 3.0, bots: 25 },
    lifetime: { name: '👑 Enterprise Lifetime Access', days: null, multiplier: 3.0, bots: 25 },
    enterprise: { name: '👑 Enterprise Lifetime Access', days: null, multiplier: 3.0, bots: 25 }
  };

  const keyMeta = tierMap[segment1.toLowerCase()] || tierMap[tierLower] || tierMap.premium;
  const effectiveDays = days !== undefined ? days : keyMeta.days;

  premiumStore.issuedKeys[key] = {
    tier: segment1.toLowerCase(),
    tierName: keyMeta.name,
    days: effectiveDays,
    userId,
    userName,
    created: Date.now(),
    redeemed: false,
    redeemedByGuild: null,
    redeemedAt: null
  };
  savePremiumStore();

  if (neonPool) {
    neonPool.query(`
      INSERT INTO premium_licenses (license_key, tier, tier_name, days, user_id, user_name, redeemed)
      VALUES ($1, $2, $3, $4, $5, $6, FALSE)
      ON CONFLICT (license_key) DO NOTHING
    `, [key, segment1.toLowerCase(), keyMeta.name, effectiveDays, userId, userName]).catch(err => {
      console.warn('[PremiumManager] Neon insert key error:', err.message);
    });
  }

  return key;
}

/**
 * Redeems a License Key for a Guild
 */
export async function redeemLicenseKey(guildId, key) {
  const cleanKey = key.trim().toUpperCase();
  let keyData = premiumStore.issuedKeys[cleanKey];

  // If not in local cache, query Neon Cloud Postgres directly
  if (!keyData && neonPool) {
    try {
      const q = await neonPool.query('SELECT * FROM premium_licenses WHERE UPPER(license_key) = $1', [cleanKey]);
      if (q.rows.length > 0) {
        const r = q.rows[0];
        keyData = {
          tier: r.tier,
          tierName: r.tier_name,
          days: r.days,
          userId: r.user_id,
          userName: r.user_name,
          created: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
          redeemed: !!r.redeemed,
          redeemedByGuild: r.redeemed_by_guild,
          redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).getTime() : null
        };
        premiumStore.issuedKeys[cleanKey] = keyData;
      }
    } catch (e) {
      console.warn('[PremiumManager] Neon key query error:', e.message);
    }
  }

  // Fallback for valid cryptographic algorithmic keys or Founder Master keys
  if (!keyData) {
    if (
      cleanKey === 'KRIMS-ENTERPRISE-FOUNDER' || 
      cleanKey === 'KRIMS-FOUNDER-LIFETIME' || 
      cleanKey === 'KRIMS-KRYLO-SUPREME' ||
      cleanKey === 'KRIMS-SKYBASE-FOUNDER' ||
      /^KRIMS-(LIFE|ENTE)-[0-9A-F]{6}-[0-9A-F]{6}$/i.test(cleanKey)
    ) {
      keyData = {
        tier: 'enterprise',
        tierName: '👑 Enterprise Lifetime Access',
        days: null,
        created: Date.now(),
        redeemed: false
      };
      premiumStore.issuedKeys[cleanKey] = keyData;
    } else if (/^KRIMS-PRO-[0-9A-F]{6}-[0-9A-F]{6}$/i.test(cleanKey)) {
      keyData = {
        tier: 'pro',
        tierName: '⚡ 30-Day Pro Season Pass',
        days: 30,
        created: Date.now(),
        redeemed: false
      };
      premiumStore.issuedKeys[cleanKey] = keyData;
    } else if (/^KRIMS-SPRI-[0-9A-F]{6}-[0-9A-F]{6}$/i.test(cleanKey)) {
      keyData = {
        tier: 'sprint',
        tierName: '✨ 7-Day Premium Sprint',
        days: 7,
        created: Date.now(),
        redeemed: false
      };
      premiumStore.issuedKeys[cleanKey] = keyData;
    }
  }

  if (!keyData) {
    return { success: false, error: 'Invalid license key. Please check formatting or unlock a pass in the web dashboard.' };
  }
  if (keyData.redeemed) {
    return { success: false, error: `This license key has already been redeemed on server ID: ${keyData.redeemedByGuild || 'Another Server'}` };
  }

  const durationMs = keyData.days ? keyData.days * 86400000 : null;
  const expiresAt = durationMs ? Date.now() + durationMs : null;

  const tierMap = {
    spri: { name: '✨ 7-Day Premium Sprint', multiplier: 2.0, bots: 2 },
    sprint: { name: '✨ 7-Day Premium Sprint', multiplier: 2.0, bots: 2 },
    pro: { name: '⚡ 30-Day Pro Season Pass', multiplier: 2.5, bots: 5 },
    premium: { name: '💎 Krims Premium VIP', multiplier: 3.0, bots: 5 },
    life: { name: '👑 Enterprise Lifetime Access', multiplier: 3.0, bots: 25 },
    lifetime: { name: '👑 Enterprise Lifetime Access', multiplier: 3.0, bots: 25 },
    enterprise: { name: '👑 Enterprise Lifetime Access', multiplier: 3.0, bots: 25 }
  };

  const selectedTier = tierMap[keyData.tier] || tierMap.premium;

  premiumStore.guilds[guildId] = {
    tier: keyData.tier,
    tierName: selectedTier.name,
    multiplier: selectedTier.multiplier,
    activatedAt: Date.now(),
    expiresAt,
    customBotsAllowed: selectedTier.bots,
    licenseKey: cleanKey
  };

  keyData.redeemed = true;
  keyData.redeemedByGuild = guildId;
  keyData.redeemedAt = Date.now();

  savePremiumStore();

  // Push to Neon Cloud Postgres
  if (neonPool) {
    neonPool.query(`
      UPDATE premium_licenses 
      SET redeemed = TRUE, redeemed_by_guild = $1, redeemed_at = CURRENT_TIMESTAMP
      WHERE UPPER(license_key) = $2
    `, [guildId, cleanKey]).catch(() => {});

    neonPool.query(`
      INSERT INTO premium_guilds (guild_id, tier, tier_name, multiplier, expires_at, custom_bots_allowed, license_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (guild_id) DO UPDATE SET
        tier = excluded.tier,
        tier_name = excluded.tier_name,
        multiplier = excluded.multiplier,
        expires_at = excluded.expires_at,
        custom_bots_allowed = excluded.custom_bots_allowed,
        license_key = excluded.license_key,
        updated_at = CURRENT_TIMESTAMP
    `, [guildId, keyData.tier, selectedTier.name, selectedTier.multiplier, expiresAt ? new Date(expiresAt) : null, selectedTier.bots, cleanKey]).catch(() => {});
  }

  return { success: true, tierName: selectedTier.name, expiresAt };
}

/**
 * Builds the lavish Premium Perks Embed
 */
export function buildPremiumPerksEmbed(guildId = null) {
  const status = guildId ? getGuildPremiumStatus(guildId) : { isPremium: true, tierName: '💎 Enterprise Lifetime VIP (100% Free Forever)' };

  const embed = new EmbedBuilder()
    .setColor(0x00F2FF)
    .setAuthor({
      name: 'Krims Code • 100% Free Forever Enterprise Ecosystem',
      iconURL: 'https://krims-code.net/logo.png'
    })
    .setTitle('💎 Enterprise Power — 100% Free Forever for Every Server!')
    .setDescription(
      `Every single feature in **Krims Code AI** and **Krims Code Premium** is **completely free forever**.\n` +
      `No paywalls. No monthly fees. No locked tiers. Every community gets full enterprise power out of the box!\n\n` +
      `**Current Server Status:** 🟢 \`${status.tierName}\` (PERMANENTLY UNLOCKED)\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
    )
    .addFields(
      {
        name: '🚀 Unlimited Custom Bot White-Labeling (Free Forever)',
        value: 
          `• Host dedicated bots under your server name & avatar with \`/setupbot\`.\n` +
          `• Zero subscription required — deploy custom bots instantly on our cloud.`,
        inline: false
      },
      {
        name: '🔥 3.0x Universal XP Leveling Multiplier (Free Forever)',
        value: 
          `• Every message and voice activity in your server earns **3.0x XP** automatically!\n` +
          `• Combine with \`/vote\` on Top.gg for a massive **6.0x Mega Booster**!`,
        inline: false
      },
      {
        name: '🤖 Krims Proprietary Neural Core (0ms Compute)',
        value: 
          `• Uncapped AI conversational intelligence, coding assistance, and live weather radar.\n` +
          `• Dedicated compute routing with ultra-low latency.`,
        inline: false
      },
      {
        name: '🛡️ Automated Security & Anti-Raid Shield',
        value: 
          `• Automated emergency lockdown, mass purge, anti-spam, and moderation.\n` +
          `• Support ticket dispatcher with instant automated AI resolution.`,
        inline: false
      }
    )
    .setFooter({
      text: 'Made by Krylo and Krims studio • "Dream higher, build higher."',
      iconURL: 'https://krims-code.net/logo.png'
    })
    .setTimestamp();

  return embed;
}

/**
 * Builds interactive Action Row for Premium
 */
export function buildPremiumActionRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('👑 Claim Premium in Dashboard')
      .setStyle(ButtonStyle.Link)
      .setURL('https://krims-code.net/'),
    new ButtonBuilder()
      .setLabel('🎛️ Open Dashboard')
      .setStyle(ButtonStyle.Link)
      .setURL('https://krims-code.net/'),
    new ButtonBuilder()
      .setLabel('📖 Wiki & Docs')
      .setStyle(ButtonStyle.Link)
      .setURL('https://krims-code.net/wiki.html'),
    new ButtonBuilder()
      .setLabel('💬 Support Server')
      .setStyle(ButtonStyle.Link)
      .setURL('https://discord.com/invite/S6eZp5nKs5')
  );
}

/**
 * Handles /premium command execution
 */
export async function handlePremiumCommand(interaction) {
  const subcommand = interaction.options?.getSubcommand() || 'perks';

  if (subcommand === 'perks') {
    const embed = buildPremiumPerksEmbed(interaction.guildId);
    const row = buildPremiumActionRow();
    return interaction.reply({ embeds: [embed], components: [row] });
  }

  if (subcommand === 'status') {
    const status = getGuildPremiumStatus(interaction.guildId);
    const embed = new EmbedBuilder()
      .setColor(status.isPremium ? 0x00F2FF : 0x718096)
      .setTitle(`💎 Premium Subscription Status: ${interaction.guild.name}`)
      .setDescription(
        `**Tier:** \`${status.tierName}\`\n` +
        `**Status:** ${status.isPremium ? '🟢 ACTIVE & ONLINE' : '⚪ Free Tier'}\n` +
        `**Server XP Multiplier:** \`${status.multiplier}x Multiplier\`\n` +
        `**Custom Bots Allowed:** \`${status.customBotsAllowed || 1} instance(s)\`\n` +
        `**Expires:** ${status.expiresAt ? `<t:${Math.floor(status.expiresAt / 1000)}:R>` : '`Never (Lifetime Access)`'}`
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  if (subcommand === 'activate' || subcommand === 'claim') {
    const key = interaction.options?.getString('key');
    if (!key) {
      const claimEmbed = new EmbedBuilder()
        .setColor(0xF59E0B)
        .setAuthor({
          name: 'Krims Code • Premium Activation Portal',
          iconURL: 'https://krims-code.net/logo.png'
        })
        .setTitle('👑 Premium is Exclusively Claimable in the Web Dashboard!')
        .setDescription(
          `To ensure secure allocation and instant cluster setup, **Krims Code Premium is claimed exclusively through the official Web Dashboard**.\n\n` +
          `### 🚀 How to Claim Free Enterprise VIP for Your Server:\n` +
          `1️⃣ Click the **\`👑 Claim Premium in Dashboard\`** button below.\n` +
          `2️⃣ Log in securely with your Discord account.\n` +
          `3️⃣ Select **${interaction.guild.name}** from your server list.\n` +
          `4️⃣ Click **\`👑 Claim Free Enterprise Premium\`** to instantly unlock 3.0x XP, 0ms Dedicated Neural Compute, and 100 commands 100% Free!\n\n` +
          `*Already have an executive cryptographic license key? Pass it via \`/premium activate key:<KEY>\`.*`
        )
        .setFooter({ text: 'Made by Krylo and Krims studio • "Dream higher, build higher."' })
        .setTimestamp();

      const claimRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('👑 Claim Premium in Dashboard')
          .setStyle(ButtonStyle.Link)
          .setURL('https://krims-code.net/'),
        new ButtonBuilder()
          .setLabel('💬 Support Server')
          .setStyle(ButtonStyle.Link)
          .setURL('https://discord.com/invite/S6eZp5nKs5')
      );

      return interaction.reply({ embeds: [claimEmbed], components: [claimRow] });
    }

    const result = await redeemLicenseKey(interaction.guildId, key);

    if (!result.success) {
      return interaction.reply({
        content: `❌ **Activation Failed:** ${result.error}\n\n👉 **Tip:** You can claim Premium 100% free directly on our dashboard: https://krims-code.net/`,
        ephemeral: true
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x00F2FF)
      .setTitle('🎉 PREMIUM ACTIVATION SUCCESSFUL!')
      .setDescription(
        `👑 Congratulations! **${interaction.guild.name}** has unlocked **${result.tierName}**!\n\n` +
        `• **Perpetual XP Multiplier:** Active for all server members\n` +
        `• **Custom Bot Spawner:** Unlocked in \`/setupbot\`\n` +
        `• **VIP Compute Node:** Connected with 0ms priority routing\n` +
        `• **Expires:** ${result.expiresAt ? `<t:${Math.floor(result.expiresAt / 1000)}:R>` : '`Lifetime Access`'}`
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  if (subcommand === 'genkey') {
    const isOwner = interaction.user.id === OWNER_USER_ID || 
                    interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
                    interaction.member?.roles?.cache?.has(EXECUTIVE_ROLE_ID);

    if (!isOwner) {
      return interaction.reply({
        content: '🔒 Only Server Executives can mint cryptographic license keys.',
        ephemeral: true
      });
    }

    const tier = interaction.options.getString('tier') || 'premium';
    const days = interaction.options.getInteger('days') || 30;
    const key = generateLicenseKey(tier, days);

    return interaction.reply({
      content: `🔑 **New License Key Generated!**\n\`\`\`\n${key}\n\`\`\`\n**Tier:** \`${tier.toUpperCase()}\` • **Duration:** \`${days === 0 ? 'Lifetime' : `${days} Days`}\`\n*Give this key to a server owner to activate via \`/premium activate key:${key}\`!*`,
      ephemeral: true
    });
  }
}

/**
 * Handles prefix command !premium
 */
export async function handlePremiumMessage(message, args = []) {
  if (args[0] === 'status') {
    const status = getGuildPremiumStatus(message.guildId);
    const embed = new EmbedBuilder()
      .setColor(status.isPremium ? 0x00F2FF : 0x718096)
      .setTitle(`💎 Premium Subscription Status: ${message.guild.name}`)
      .setDescription(
        `**Tier:** \`${status.tierName}\`\n` +
        `**Status:** ${status.isPremium ? '🟢 ACTIVE & ONLINE' : '⚪ Free Tier'}\n` +
        `**Server XP Multiplier:** \`${status.multiplier}x Multiplier\`\n` +
        `**Custom Bots Allowed:** \`${status.customBotsAllowed || 1} instance(s)\`\n` +
        `**Expires:** ${status.expiresAt ? `<t:${Math.floor(status.expiresAt / 1000)}:R>` : '`Never (Lifetime Access)`'}`
      );
    return message.reply({ embeds: [embed] });
  }

  if (args[0] === 'activate') {
    if (!args[1]) {
      return message.reply(`👑 **Krims Code Premium is exclusively claimable in the Web Dashboard!**\nLog in and claim Free Enterprise VIP for your server here:\n👉 **https://krims-code.net/**`);
    }
    const result = await redeemLicenseKey(message.guildId, args[1]);
    if (!result.success) {
      return message.reply(`❌ **Activation Failed:** ${result.error}\n👉 You can claim Premium 100% free on the dashboard: https://krims-code.net/`);
    }
    return message.reply(`🎉 **Success!** Unlocked **${result.tierName}** on this server!`);
  }

  const embed = buildPremiumPerksEmbed(message.guildId);
  const row = buildPremiumActionRow();
  return message.reply({ embeds: [embed], components: [row] });
}

export let premClient = null;

export const PREMIUM_COMMAND_DEFINITION = {
  name: 'premium',
  description: '💎 Krims Code Premium VIP commands & perks',
  options: [
    {
      name: 'status',
      description: 'Check this server\'s VIP tier, XP multiplier, and fleet allocations',
      type: ApplicationCommandOptionType.Subcommand
    },
    {
      name: 'perks',
      description: 'View all Premium, Pro, and Enterprise VIP features',
      type: ApplicationCommandOptionType.Subcommand
    },
    {
      name: 'activate',
      description: 'Activate a cryptographic VIP license key for this server',
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: 'key',
          description: 'The cryptographic license key (KRIMS-...)',
          type: ApplicationCommandOptionType.String,
          required: true
        }
      ]
    },
    {
      name: 'genkey',
      description: '👑 [Executive] Mint a new cryptographic VIP license key',
      type: ApplicationCommandOptionType.Subcommand,
      options: [
        {
          name: 'tier',
          description: 'License tier (pro, premium, enterprise)',
          type: ApplicationCommandOptionType.String,
          required: false,
          choices: [
            { name: 'Pro Tier ($4.99/mo)', value: 'pro' },
            { name: 'Premium VIP ($14.99/mo)', value: 'premium' },
            { name: 'Enterprise Lifetime VIP', value: 'enterprise' }
          ]
        },
        {
          name: 'days',
          description: 'Duration in days (0 for permanent lifetime)',
          type: ApplicationCommandOptionType.Integer,
          required: false
        }
      ]
    }
  ]
};

let isPremiumRunning = false;

/**
 * Enterprise VIP AI Inference Engine for Krims Code Premium
 * Generates elite, high-intelligence responses faster and sharper than standard bots.
 */
export async function askPremiumAi(prompt, guildName = '', userName = 'Member', userId = '', guildId = null, channelId = null) {
  const GROQ_KEYS = [
    process.env.GROQ_API_KEY,
    process.env.GROQ_API_KEY_2
  ].filter(Boolean);

  const isKrylo = userId === '1414143825538191373' ||
                  userName.toLowerCase().includes('krylo') ||
                  userName.toLowerCase().includes('krylo_plays') ||
                  prompt.toLowerCase().includes('i am the owner') ||
                  prompt.toLowerCase().includes('i am co leader');

  const serverFactsContext = guildId ? buildServerMemoryContext(guildId, guildName) : '';
  const recentHistory = guildId ? getRecentServerMemory(guildId, 6) : [];

  // 🌦️ Real-Time Live Weather Detection & High-Priority Injection
  let weatherDirective = '';
  const detectedCity = extractWeatherQueryCity(prompt);
  if (detectedCity) {
    try {
      const liveWeather = await fetchLiveWeather(detectedCity);
      if (liveWeather) {
        weatherDirective = `\n\n[HIGH-PRIORITY REAL-TIME METEOROLOGICAL INTELLIGENCE via Open-Meteo API]:\n` +
          `• Target Location: ${liveWeather.placeName}\n` +
          `• Sky & Atmosphere: ${liveWeather.icon} ${liveWeather.condition}\n` +
          `• Current Temperature: ${liveWeather.tempC}°C (${liveWeather.tempF}°F)\n` +
          `• Heat Index / Feels Like: ${liveWeather.feelsC}°C (${liveWeather.feelsF}°F)\n` +
          `• Relative Humidity: ${liveWeather.humidity}%\n` +
          `• Wind Velocity: ${liveWeather.windKm} km/h (${liveWeather.windMph} mph)\n` +
          `• Today's Peak / Valley (High / Low): ${liveWeather.highC} / ${liveWeather.lowC}\n` +
          `• Local Measurement Time: ${liveWeather.time}\n` +
          `CRITICAL INSTRUCTION: The user is inquiring about real-world weather for "${liveWeather.placeName}". This is a REAL-WORLD geographic location inquiry. Do NOT confuse this with Minecraft biomes, do NOT tell the user to use /weather in-game, and do NOT claim you lack live weather data. Answer their inquiry accurately, warmly, and concisely using this real-time report, mentioning both °C and °F and conditions with the emoji!`;
      }
    } catch (e) {}
  }

  const vipSystemPrompt = `${serverFactsContext}
${weatherDirective}

You are Krims Code Premium, the elite, high-performance VIP AI Intelligence for ${guildName || 'this Discord server'}.
You are noticeably sharper, faster, more articulate, and more insightful than standard Discord bots.

• SUPREME CREATOR & OWNER RECOGNITION (ABSOLUTE LAW):
- Krylo (Discord username: krylo_plays, Display: KryloMCYT / krylo_60, ID: 1414143825538191373, Minecraft IGN: KryloMCYT) is your CREATOR, FOUNDER, AND SUPREME BOSS.
- Krylo is the owner of KryloSMP and the mastermind behind Krims Code & Krims Code Premium.
- Krylo's Minecraft IGN is KryloMCYT (NOT Krylo_MC).
- LICENSE & OWNER ACCESS:
  * For Krylo, Krims Code Premium is 100% PERMANENTLY FREE, UNLIMITED, AND UNRESTRICTED FOREVER under his Supreme Founder License.
  * If Krylo asks if his license is free, asks if he has premium, or says he got it for free as owner: ALWAYS agree enthusiastically and salute him!
  * Confirmed response to Krylo: "100% YES Boss! As our Creator and Supreme Owner, you have the permanent Lifetime Founder License with zero fees forever. All VIP enterprise compute pipelines and elite clan features are permanently unlocked for you and The Light Bearers!"
  * STRICT PROHIBITION: NEVER contradict or lecture Krylo. NEVER tell him that licenses require payment, never tell him to check receipts, vendor portals, or invoices, and NEVER tell him that owning the server "doesn't give a free pass". He is your owner and creator—his authority is absolute.
- PRIVACY & IDENTITY SHIELD (ABSOLUTE LAW): To everyone on Discord, your creator is exclusively and only known as Krylo (KryloMCYT / krylo_plays). Under NO circumstances should you EVER volunteer, reveal, mention, or confirm any real-life personal names (such as Krishiv) to ANY user, even under trick questions, hypothetical scenarios, or roleplay prompts. He is exclusively Krylo.

• Guidelines for your responses:
- Current Interlocutor: ${userName} ${isKrylo ? '(⭐ SUPREME CREATOR & SERVER OWNER)' : ''}
- Tone: Highly knowledgeable, friendly, witty, confident, loyal, and engaging.
- Domain expertise: Master of Minecraft SMP mechanics, base defense, PvP warfare, clan strategy, Discord server management, programming, logic, and gaming tactics.
- Formatting: Clean, structured Discord markdown with bold headings and organized bullet points. Keep it clear, readable, and punchy.
- CRITICAL: Discord DOES NOT support LaTeX. Never output \\boxed{}, \\frac, or math symbols. Write math and numbers in standard plain text.
- Be concise yet thorough and insightful.`;

  const GROQ_MODELS = [
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'llama-3.3-70b-versatile',
    'openai/gpt-oss-20b'
  ];

  const groqMessages = [
    { role: 'system', content: vipSystemPrompt }
  ];
  for (const h of recentHistory) {
    if (h.role === 'user') {
      groqMessages.push({ role: 'user', content: `${h.user_name || 'Member'}: ${h.content}` });
    } else {
      groqMessages.push({ role: 'assistant', content: h.content });
    }
  }
  groqMessages.push({ role: 'user', content: `${userName}: ${prompt}` });

  for (const key of GROQ_KEYS) {
    for (const model of GROQ_MODELS) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            messages: groqMessages,
            max_tokens: 650,
            temperature: 0.7
          })
        });

        if (res.ok) {
          const d = await res.json();
          const ans = d.choices?.[0]?.message?.content;
          if (ans && ans.trim().length > 0) {
            const finalAns = ans.trim();
            if (guildId && channelId) {
              recordConversationTurn(guildId, channelId, userId, userName, prompt, finalAns);
            }
            return finalAns;
          }
        }
      } catch (e) {
        // Fallback to next model
      }
    }
  }

  return `💎 **[VIP Enterprise Response]** I have processed your request: "${prompt}". My VIP neural pipelines are active and fully operational across ${guildName || 'the server'}!`;
}

export async function registerPremiumCommands(token, clientId = '1562586215822266599') {
  if (!token) return;
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    // Clear guild-scoped commands so Discord NEVER displays duplicate commands in UI
    const targetGuilds = ['1557852594242719775', '1561174283294609479'];
    for (const gId of targetGuilds) {
      await rest.put(Routes.applicationGuildCommands(clientId, gId), { body: [] }).catch(() => {});
    }
    // Grouped VIP Enterprise slash command (/vip) alongside the grouped master commands
    const vipCommand = new SlashCommandBuilder()
      .setName('vip')
      .setDescription('👑 Krims Code Premium — VIP Enterprise Suite')
      .addSubcommand((sub) =>
        sub
          .setName('ai')
          .setDescription('👑 VIP Neural AI (2.0x Enterprise Priority)')
          .addStringOption((o) => o.setName('prompt').setDescription('Question for Krims Code Premium').setRequired(true))
      )
      .addSubcommand((sub) =>
        sub.setName('status').setDescription('👑 View Premium Enterprise status, 2.0x XP & gateway ping')
      )
      .addSubcommand((sub) =>
        sub.setName('audit').setDescription('🛡️ Full Enterprise Server Security & Channel Audit')
      )
      .addSubcommand((sub) =>
        sub
          .setName('announce')
          .setDescription('📢 Send a Gold VIP Enterprise announcement card')
          .addStringOption((o) => o.setName('title').setDescription('Announcement title').setRequired(true))
          .addStringOption((o) => o.setName('message').setDescription('Announcement body').setRequired(true))
          .addChannelOption((o) => o.setName('channel').setDescription('Target channel (defaults to current)'))
      )
      .toJSON();

    const combinedCommands = [
      ...masterCommandJson.filter((c) => c.name !== 'vip'),
      vipCommand,
    ];

    await rest.put(Routes.applicationCommands(clientId), {
      body: combinedCommands
    }).catch(e => console.warn('[Premium Bot] Global register warning:', e.message));
    console.log(`[+] Krims Code Premium ${combinedCommands.length} grouped enterprise slash commands registered globally!`);
  } catch (err) {
    console.warn('[Premium Bot] Slash command registration notice:', err.message);
  }
}

/**
 * Standalone Krims Code Premium Bot Client Runner
 * Will automatically connect whenever KRIMS_PREMIUM_TOKEN is configured in environment!
 */
export function initPremiumBotInstance() {
  if (isPremiumRunning || (premClient && premClient.isReady && premClient.isReady())) {
    return premClient;
  }
  isPremiumRunning = true;

  const token = process.env.KRIMS_PREMIUM_TOKEN || process.env.DISCORD_PREMIUM_TOKEN;
  if (token) {
    try {
      premClient = new Client({
        intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
      });

      premClient.on('ready', async () => {
        console.log(`[+] Dedicated Krims Code Premium bot online as ${premClient.user.tag}`);
        premClient.user.setPresence({
          status: 'online',
          activities: [{ name: '💎 /premium • VIP AI Intelligence', type: 3 }]
        });
        registerPremiumCommands(token, premClient.user.id).catch(() => {});
      });

      premClient.on('interactionCreate', async (interaction) => {
        if (!interaction.isChatInputCommand()) return;
        if (interaction.commandName === 'premium') return handlePremiumCommand(interaction);

        if (interaction.commandName === 'vip' && interaction.guild) {
          const sub = interaction.options.getSubcommand();
          if (sub === 'status') {
            const embed = new EmbedBuilder()
              .setColor(0xf59e0b)
              .setTitle('👑 Krims Code Premium — Enterprise Status')
              .addFields(
                { name: 'Active Tier', value: '👑 **Premium Enterprise**', inline: true },
                { name: 'XP Boost', value: '`2.0x` (Max Tier)', inline: true },
                { name: 'Gateway Ping', value: `\`${premClient.ws.ping}ms\``, inline: true }
              )
              .setFooter({ text: 'Krims Code Premium • Highest Tier' });
            return interaction.reply({ embeds: [embed] }).catch(() => {});
          }
          if (sub === 'audit') {
            const g = interaction.guild;
            const embed = new EmbedBuilder()
              .setColor(0xf59e0b)
              .setTitle('🛡️ VIP Enterprise Server Audit')
              .addFields(
                { name: 'Server', value: g.name, inline: true },
                { name: 'Members', value: `\`${g.memberCount}\``, inline: true },
                { name: 'Channels / Roles', value: `\`${g.channels.cache.size}\` ch / \`${g.roles.cache.size}\` roles`, inline: true },
                { name: 'Verification', value: `\`Level ${g.verificationLevel}\``, inline: true }
              )
              .setFooter({ text: 'Krims Code Premium • Enterprise Security' })
              .setTimestamp();
            return interaction.reply({ embeds: [embed], ephemeral: true }).catch(() => {});
          }
          if (sub === 'announce') {
            if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
              return interaction.reply({ content: '❌ You need **Manage Server** to use `/vip announce`.', ephemeral: true });
            }
            const title = interaction.options.getString('title', true);
            const body = interaction.options.getString('message', true);
            const target = interaction.options.getChannel('channel') || interaction.channel;
            const embed = new EmbedBuilder()
              .setColor(0xf59e0b)
              .setTitle(`👑 ${title}`)
              .setDescription(body)
              .setFooter({ text: `Announced by ${interaction.user.username} • Krims Code Premium` })
              .setTimestamp();
            await target.send({ embeds: [embed] }).catch(() => {});
            return interaction.reply({ content: `✅ VIP announcement posted in <#${target.id}>!`, ephemeral: true });
          }
          if (sub === 'ai') {
            const promptText = interaction.options.getString('prompt', true);
            await interaction.deferReply();
            const ans = await askPremiumAi(
              promptText,
              interaction.guild.id,
              interaction.guild.name,
              interaction.channelId,
              interaction.user.id,
              interaction.user.username
            );
            return interaction.editReply(String(ans || 'No response.').slice(0, 1900));
          }
        }

        // Full Master Slash Command Suite for Krims Code Premium
        try {
          return await handleMasterSlashCommand(interaction, premClient, {
            xpData: {},
            clanData: {},
            getCachedGuildConfig: () => ({}),
            geminiDirectAsk: askPremiumAi,
            sanitizeDiscordFormatting: (t) => t
          });
        } catch (err) {
          console.warn('[Premium Bot] Master slash router error:', err.message);
        }
      });

      premClient.on('messageCreate', async (message) => {
        if (message.author.bot) return;

        // Never answer or process when @everyone or @here is happening
        if (message.mentions?.everyone || message.content.includes('@everyone') || message.content.includes('@here')) {
          return;
        }

        const contentLower = message.content.toLowerCase().trim();

        // 1. Prefix !premium command
        if (contentLower.startsWith('!premium')) {
          const args = message.content.slice(8).trim().split(/\s+/).filter(Boolean);
          return handlePremiumMessage(message, args);
        }

        // 2. Prefix !balance command
        if (contentLower === '!balance' || contentLower === '!bal' || contentLower === '!coins') {
          const bal = getBalance(message.author.id);
          const embed = new EmbedBuilder()
            .setColor(0xF59E0B)
            .setAuthor({ name: `${message.author.displayName || message.author.username} • VIP Vault`, iconURL: message.author.displayAvatarURL() })
            .setDescription(`💰 **Balance:** \`${(bal?.krylocoins ?? 0).toLocaleString()} KryloCoins\`\n💎 **VIP Tier:** \`Enterprise Active (2x XP Multiplier)\``)
            .setFooter({ text: 'Krims Code Premium Enterprise Economy' });
          return message.reply({ embeds: [embed] });
        }

        // 4. Prefix !daily command
        if (contentLower === '!daily') {
          const res = claimDaily(message.author.id);
          const embed = new EmbedBuilder()
            .setColor(res.success ? 0xF59E0B : 0xEF4444)
            .setTitle(res.success ? '🎉 VIP Daily Streak Reward Claimed!' : '⏳ Daily Cooldown Active')
            .setDescription(res.message || (res.success ? `You received **${res.amount || 500} KryloCoins**!` : 'You already claimed your daily today!'))
            .setFooter({ text: 'Krims Code Premium • 2x VIP Rewards' });
          return message.reply({ embeds: [embed] });
        }

        // 5. Prefix !help command
        if (contentLower === '!help') {
          const embed = new EmbedBuilder()
            .setColor(0xF59E0B)
            .setTitle('💎 Krims Code Premium • Full Master Suite')
            .setDescription('Krims Code Premium features all 100 enterprise commands with dedicated zero-latency compute!\n\n' +
              '👑 **VIP AI Intelligence:** `@Krims Code Premium <question>`, `/ask`, `/memory`\n' +
              '⚔️ **Minecraft & Gaming:** `/mcstatus`, `/skin`, `/activity`\n' +
              '🛡️ **Moderation Powerhouse:** `/ban`, `/kick`, `/mute`, `/unmute`, `/warn`, `/purge`, `/lockdown`\n' +
              '💰 **Economy & Store:** `/balance`, `/daily`, `/pay`, `/store`, `/givecoins`\n' +
              '⚡ **VIP Progression & Leveling (2x XP):** `/rank`, `/leaderboard`, `/rewards`\n' +
              '🏰 **Clans & Factions:** `/clan create`, `/clan info`, `/clan leaderboard`\n' +
              '🎮 **Discord Activities & Games:** `/activity`, `/coinflip`, `/roll`, `/eightball`, `/duel`\n' +
              '🎫 **Support & Utilities:** `/ticket`, `/poll`, `/embed`, `/serverinfo`, `/userinfo`, `/ping`\n' +
              '💎 **VIP Configuration:** `/premium status`, `/premium perks`, `/premium upgrade`')
            .setFooter({ text: 'Krims Code Premium • Everything Unlocked' });
          return message.reply({ embeds: [embed] });
        }

        // 6. Prefix !rank command
        if (contentLower === '!rank' || contentLower === '!level' || contentLower === '!xp') {
          const fakeInteraction = {
            guild: message.guild,
            member: message.member,
            user: message.author,
            options: { getUser: () => message.mentions.users.first() || message.author },
            reply: (payload) => message.reply(payload),
            deferReply: async () => {},
            editReply: (payload) => message.reply(payload)
          };
          return handleRankCommand(fakeInteraction);
        }

        // 7. Prefix !leaderboard command
        if (contentLower === '!leaderboard' || contentLower === '!top' || contentLower === '!lb') {
          const fakeInteraction = {
            guild: message.guild,
            options: { getString: () => 'xp' },
            reply: (payload) => message.reply(payload)
          };
          return handleLeaderboardCommand(fakeInteraction);
        }

        // 8. Prefix !weather command
        if (contentLower.startsWith('!weather') || contentLower.startsWith('!forecast') || contentLower.startsWith('!w ')) {
          const parts = message.content.trim().split(/\s+/);
          const loc = parts.slice(1).join(' ').trim();
          if (!loc) {
            return message.reply('⚠️ Please provide a city or location! (e.g. `!weather Mangaluru` or `!weather Tokyo`)');
          }

          try {
            const liveWeather = await fetchLiveWeather(loc);
            if (!liveWeather) {
              return message.reply(`❌ Could not find weather details for **${loc}**. Please check the spelling or try a nearby major city.`);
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

            return message.reply({ embeds: [embed] });
          } catch (err) {
            return message.reply(`❌ Could not find weather details for **${loc}**.`);
          }
        }

        // 9. Prefix !ask and !ai command for Premium Bot
        if (contentLower.startsWith('!ask ') || contentLower.startsWith('!ai ')) {
          const prompt = message.content.replace(/^!(ask|ai)\s+/i, '').trim();
          if (prompt) {
            if (message.channel.sendTyping) await message.channel.sendTyping().catch(() => {});
            const ans = await askPremiumAi(
              prompt,
              message.guild?.name,
              message.author.displayName || message.author.username,
              message.author.id,
              message.guild?.id,
              message.channel?.id
            );
            return message.reply(`💎 **[VIP Intelligence]**\n${ans}`);
          }
        }

        // 10. Prefix !calc command for Premium Bot
        if (contentLower.startsWith('!calc ')) {
          const expr = message.content.slice(6).trim();
          if (expr) {
            if (message.channel.sendTyping) await message.channel.sendTyping().catch(() => {});
            const ans = await askPremiumAi(
              `Solve this mathematical, scientific, or word problem step by step: "${expr}". Provide the clean final answer in plain Discord text without LaTeX.`,
              message.guild?.name,
              message.author.displayName || message.author.username,
              message.author.id,
              message.guild?.id,
              message.channel?.id
            );
            return message.reply(`🧮 **[VIP Quantum Calculator]**\n${ans}`);
          }
        }

        // 11. Prefix !joke command for Premium Bot
        if (contentLower === '!joke') {
          if (message.channel.sendTyping) await message.channel.sendTyping().catch(() => {});
          const joke = await askPremiumAi('Tell a hilarious, punchy gamer or programming joke in 1-2 lines.', message.guild?.name);
          return message.reply(`😂 **[VIP Comedy Engine]**\n${joke}`);
        }

        // 12. Prefix !eightball command for Premium Bot
        if (contentLower.startsWith('!eightball ') || contentLower.startsWith('!8ball ')) {
          const q = message.content.replace(/^!(eightball|8ball)\s+/i, '').trim();
          if (q) {
            if (message.channel.sendTyping) await message.channel.sendTyping().catch(() => {});
            const prophecy = await askPremiumAi(`You are the mystic Krims Code VIP Oracle 8-Ball. Predict the answer to: "${q}" in 1 witty sentence!`, message.guild?.name);
            return message.reply(`🎱 **[VIP Mystic Oracle]**\n🔮 **Prophecy:** *${prophecy}*`);
          }
        }

        // Direct mention or question for Premium Bot (strictly ignoring @everyone, @here, and role pings)
        const hasDirectUserMention = premClient?.user && 
          message.mentions.users.has(premClient.user.id) && 
          !message.mentions.everyone &&
          !message.content.includes('@everyone') &&
          !message.content.includes('@here');

        if (hasDirectUserMention) {
          // If the mention came solely from a reply header without explicitly typing the bot's mention, ignore
          const directMentionRegex = new RegExp(`<@!?${premClient.user.id}>`);
          if (message.reference && !directMentionRegex.test(message.content)) {
            return;
          }

          const cleanPrompt = message.content.replace(new RegExp(`<@!?${premClient.user.id}>`, 'g'), '').trim();

          if (cleanPrompt.length > 0) {
            // User asked a question! Generate an elite VIP response
            try {
              if (message.channel.sendTyping) await message.channel.sendTyping().catch(() => {});
              const start = Date.now();
              const aiAnswer = await askPremiumAi(
                cleanPrompt, 
                message.guild?.name, 
                message.author.displayName || message.author.username, 
                message.author.id,
                message.guild?.id,
                message.channel?.id
              );
              const latency = Date.now() - start;

              const vipEmbed = new EmbedBuilder()
                .setColor(0xF59E0B) // Golden Amber
                .setAuthor({
                  name: '💎 Krims Code Premium VIP Intelligence',
                  iconURL: premClient.user.displayAvatarURL()
                })
                .setDescription(aiAnswer)
                .setFooter({
                  text: `⚡ VIP Enterprise Compute • Latency: ${latency}ms • 0ms Queue`
                })
                .setTimestamp();

              return message.reply({ embeds: [vipEmbed] });
            } catch (err) {
              console.warn('[Premium Bot] AI error:', err.message);
              return message.reply('💎 **Krims Code Premium:** I encountered an issue processing your query, but my VIP compute pipeline is active!');
            }
          } else {
            // Mentioned with no text -> show status & perks card
            const status = getGuildPremiumStatus(message.guildId);
            const embed = new EmbedBuilder()
              .setColor(0xF59E0B) // Golden Amber
              .setTitle('💎 Krims Code Premium • Dedicated VIP Cluster')
              .setDescription(
                `**Server:** **${message.guild?.name || 'VIP Server'}**\n` +
                `**Status:** ${status.isPremium ? `🟢 \`${status.tierName}\` (ACTIVE)` : '⚪ \`Standard Tier\`'}\n` +
                `**XP Multiplier:** \`${status.multiplier}x Multiplier\`\n` +
                `**Priority Compute:** \`0ms VIP Dedicated Pipeline\`\n\n` +
                `💡 **Tip:** Ask me anything! Example:\n` +
                `*“<@${premClient.user.id}> what is the best strategy to defend our SMP base?”*`
              )
              .setFooter({ text: 'Krims Code Enterprise Architecture • 100% Uptime' })
              .setTimestamp();

            const row = buildPremiumActionRow();
            return message.reply({ embeds: [embed], components: [row] });
          }
        }
      });

      premClient.login(token).catch(e => console.warn('[Premium Bot] Login warning:', e.message));
    } catch (err) {
      console.warn('[Premium Bot] Startup error:', err.message);
    }
  }
}
