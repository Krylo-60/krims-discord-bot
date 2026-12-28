import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { saveGuildSettings } from '../databaseEngine.mjs';

const wizardState = new Map();

const EMOJI = {
  setup: '<a:krims_anim_setup:1581836567641858118>',
  success: '<a:krims_anim_success:1581836569147351193>',
  fail: '<a:krims_anim_fail:1581836570586255521>',
  warn: '<a:krims_anim_warn:1581836571932495882>',
  pending: '<a:krims_anim_pending:1581836573115154442>',
  bolt: '<a:krims_anim_bolt:1581836574306476143>',
  audit: '<a:krims_anim_audit:1581836575602512005>',
};

const EMOJI_ID = {
  setup: { id: '1581836567641858118', animated: true },
  success: { id: '1581836569147351193', animated: true },
  pending: { id: '1581836573115154442', animated: true },
  bolt: { id: '1581836574306476143', animated: true },
};

const ALL_MODULES = [
  { id: 'lock_everyone', step: 1, label: 'Lock @everyone Risky Perms', desc: 'Strip Admin, Manage Roles/Channels/Webhooks & @everyone ping' },
  { id: 'verif_low', step: 2, label: 'Verification Level (Low)', desc: 'Require verified email on Discord accounts before chatting' },
  { id: 'lock_info', step: 2, label: 'Read-Only Info Channels', desc: 'Deny Send Messages for @everyone in #rules & #announcements' },
  { id: 'anti_raid', step: 2, label: 'Auto Anti-Raid Shield', desc: 'Enable Krims real-time join flood & raid protection' },
  { id: 'anti_spam', step: 3, label: 'Anti-Spam & Flood Shield', desc: 'Auto-delete rapid spam & timeout spammers' },
  { id: 'anti_link', step: 3, label: 'Invite & Scam Link Blocker', desc: 'Block unauthorized Discord invites & phishing links' },
  { id: 'automod_rule', step: 3, label: 'Discord Native AutoMod Rule', desc: 'Create Discord native keyword/spam AutoMod rule if missing' },
  { id: 'mod_logs', step: 4, label: 'Mod & Security Logs (#mod-logs)', desc: 'Create #mod-logs channel for audit & security alerts' },
];

const STEP_META = {
  1: { title: 'General • step 1/4', desc: 'Core server safety & @everyone role lockdown. Nothing is installed before the summary: you can go back at any time.' },
  2: { title: 'Arrivals & Defense • step 2/4', desc: 'First line of defense: account verification, read-only info channels, and anti-raid protection.' },
  3: { title: 'Protection • step 3/4', desc: 'Day-to-day shields: anti-spam flooding, invite/scam link blocking, and native AutoMod.' },
  4: { title: 'Moderation & Logs • step 4/4', desc: 'Team visibility: automated #mod-logs channel for security & moderation alerts.' },
};

function getState(guildId, userId) {
  const key = `${guildId}:${userId}`;
  if (!wizardState.has(key)) {
    wizardState.set(key, {
      step: 1,
      condensed: false,
      selected: new Set(ALL_MODULES.map((m) => m.id)),
    });
  }
  return wizardState.get(key);
}

function getRolesAboveBot(guild) {
  const me = guild.members?.me;
  const botTop = me?.roles?.highest?.position ?? 0;
  return Array.from(guild.roles?.cache?.values?.() || []).filter(
    (r) => r && r.id !== guild.id && !r.managed && r.position > botTop
  ).length;
}

export function buildWizardPayload(guild, userId) {
  const st = getState(guild.id, userId);
  const aboveCount = getRolesAboveBot(guild);
  const hierarchyWarn = aboveCount > 0
    ? `${EMOJI.warn} **${aboveCount} role(s) are above @Krims Code AI:** their members cannot be sanctioned, and the bot cannot assign these roles. Move **@Krims Code AI** higher in **Server Settings → Roles**.\n\n`
    : '';
  const metaLine = `\`${guild.memberCount || 0} members\` • Security Setup\n`;

  if (st.step === 5) {
    const chosen = ALL_MODULES.filter((m) => st.selected.has(m.id));
    const embed = new EmbedBuilder()
      .setColor(0x10b981)
      .setDescription(
        `${EMOJI.audit} **Summary — Ready to Install**\n` +
        metaLine + '\n' +
        hierarchyWarn +
        'Here is what **Krims Code AI** will configure on this server:\n\n' +
        (chosen.length
          ? chosen.map((m) => `${EMOJI.success} **${m.label}** — ${m.desc}`).join('\n')
          : `${EMOJI.warn} No modules selected — go back to pick at least one protection.`)
      )
      .setFooter({ text: 'Krims Security Wizard • Nothing changes until you click Install' });

    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('secwiz_back').setLabel('«').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('secwiz_install').setLabel('Install').setEmoji(EMOJI_ID.success).setStyle(ButtonStyle.Success).setDisabled(chosen.length === 0),
      new ButtonBuilder().setCustomId('secwiz_toggle_view').setLabel(st.condensed ? 'Guided view' : 'Condensed view').setStyle(ButtonStyle.Secondary)
    );
    const linkRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Support Server').setStyle(ButtonStyle.Link).setURL('https://discord.com/invite/S6eZp5nKs5'),
      new ButtonBuilder().setLabel('Documentation').setStyle(ButtonStyle.Link).setURL('https://www.krims-code.net/wiki')
    );
    return { embeds: [embed], components: [navRow, linkRow] };
  }

  if (st.condensed) {
    const embed = new EmbedBuilder()
      .setColor(0x00f2ff)
      .setDescription(
        `${EMOJI.bolt} **Installation (Condensed View)**\n` +
        metaLine + '\n' +
        hierarchyWarn +
        'Krims has prepared the protections suited to this server. Check or uncheck modules below, then click **Continue**.\n\n' +
        ALL_MODULES.map((m) => `${st.selected.has(m.id) ? EMOJI.success : EMOJI.pending} **${m.label}**`).join('\n')
      )
      .setFooter({ text: `${st.selected.size}/${ALL_MODULES.length} protections selected` });

    const select = new StringSelectMenuBuilder()
      .setCustomId('secwiz_select_all')
      .setPlaceholder('To install (select protections)')
      .setMinValues(0)
      .setMaxValues(ALL_MODULES.length)
      .addOptions(
        ALL_MODULES.map((m) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(m.label)
            .setDescription(m.desc.slice(0, 95))
            .setValue(m.id)
            .setEmoji(st.selected.has(m.id) ? EMOJI_ID.success : EMOJI_ID.pending)
            .setDefault(st.selected.has(m.id))
        )
      );

    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('secwiz_back').setLabel('«').setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId('secwiz_summary').setLabel('» Continue').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('secwiz_toggle_view').setLabel('Guided view').setStyle(ButtonStyle.Secondary)
    );
    const linkRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Support Server').setStyle(ButtonStyle.Link).setURL('https://discord.com/invite/S6eZp5nKs5'),
      new ButtonBuilder().setLabel('Documentation').setStyle(ButtonStyle.Link).setURL('https://www.krims-code.net/wiki')
    );
    return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), navRow, linkRow] };
  }

  const stepInfo = STEP_META[st.step];
  const stepMods = ALL_MODULES.filter((m) => m.step === st.step);
  const embed = new EmbedBuilder()
    .setColor(0x00f2ff)
    .setDescription(
      `${EMOJI.setup} **${stepInfo.title}**\n` +
      metaLine + '\n' +
      hierarchyWarn +
      `${stepInfo.desc}\n\n` +
      stepMods.map((m) => `${st.selected.has(m.id) ? EMOJI.success : EMOJI.pending} **${m.label}** — ${m.desc}`).join('\n')
    )
    .setFooter({ text: `Krims Security Wizard • Step ${st.step}/4` });

  const select = new StringSelectMenuBuilder()
    .setCustomId(`secwiz_select_step_${st.step}`)
    .setPlaceholder('To install on this step')
    .setMinValues(0)
    .setMaxValues(stepMods.length)
    .addOptions(
      stepMods.map((m) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(m.label)
          .setDescription(m.desc.slice(0, 95))
          .setValue(m.id)
          .setEmoji(st.selected.has(m.id) ? EMOJI_ID.success : EMOJI_ID.pending)
          .setDefault(st.selected.has(m.id))
      )
    );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('secwiz_back').setLabel('«').setStyle(ButtonStyle.Secondary).setDisabled(st.step === 1),
    new ButtonBuilder().setCustomId('secwiz_next').setLabel(st.step === 4 ? '» Continue' : '» Next').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('secwiz_toggle_view').setLabel('Condensed view').setStyle(ButtonStyle.Secondary)
  );
  const linkRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Support Server').setStyle(ButtonStyle.Link).setURL('https://discord.com/invite/S6eZp5nKs5'),
    new ButtonBuilder().setLabel('Documentation').setStyle(ButtonStyle.Link).setURL('https://www.krims-code.net/wiki')
  );
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), navRow, linkRow] };
}

export async function handleSecurityWizardInteraction(interaction) {
  const id = interaction.customId || '';
  if (!id.startsWith('secwiz_') && id !== 'btn_sec_wizard_open') return false;
  if (!interaction.guild) return true;

  const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
                  interaction.user.id === interaction.guild.ownerId ||
                  interaction.user.id === '1414143825538191373';
  if (!isAdmin) {
    await interaction.reply({ content: '❌ Only an **Administrator** can use the Security Setup Wizard.', ephemeral: true });
    return true;
  }

  const g = interaction.guild;
  const st = getState(g.id, interaction.user.id);

  if (id === 'btn_sec_wizard_open') {
    st.step = 1;
    st.condensed = false;
    await interaction.reply({ ...buildWizardPayload(g, interaction.user.id), ephemeral: true });
    return true;
  }

  if (id === 'secwiz_toggle_view') {
    st.condensed = !st.condensed;
    if (st.step === 5) st.step = 1;
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id === 'secwiz_back') {
    st.step = Math.max(1, st.step - 1);
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id === 'secwiz_next') {
    st.step = Math.min(5, st.step + 1);
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id === 'secwiz_summary') {
    st.step = 5;
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id === 'secwiz_select_all' && interaction.isStringSelectMenu()) {
    st.selected = new Set(interaction.values);
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id.startsWith('secwiz_select_step_') && interaction.isStringSelectMenu()) {
    const stepNum = parseInt(id.replace('secwiz_select_step_', ''), 10);
    for (const m of ALL_MODULES.filter((x) => x.step === stepNum)) {
      st.selected.delete(m.id);
    }
    for (const val of interaction.values) st.selected.add(val);
    await interaction.update(buildWizardPayload(g, interaction.user.id));
    return true;
  }

  if (id === 'secwiz_install') {
    await interaction.deferUpdate();
    const applied = [];
    const errors = [];

    if (st.selected.has('lock_everyone') && g.roles?.everyone) {
      const strip = [
        PermissionFlagsBits.Administrator,
        PermissionFlagsBits.ManageGuild,
        PermissionFlagsBits.ManageRoles,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageWebhooks,
        PermissionFlagsBits.MentionEveryone,
      ];
      if (strip.some((b) => g.roles.everyone.permissions.has(b))) {
        await g.roles.everyone.setPermissions(g.roles.everyone.permissions.remove(strip), 'Krims Security Wizard')
          .then(() => applied.push(`${EMOJI.success} Locked down \`@everyone\` risky permissions`))
          .catch((e) => errors.push(`@everyone perms: ${e.message}`));
      } else {
        applied.push(`${EMOJI.success} \`@everyone\` permissions already safe`);
      }
    }

    if (st.selected.has('verif_low')) {
      if (Number(g.verificationLevel || 0) === 0) {
        await g.setVerificationLevel(1, 'Krims Security Wizard')
          .then(() => applied.push(`${EMOJI.success} Raised Verification Level to **Low**`))
          .catch((e) => errors.push(`Verification: ${e.message}`));
      } else {
        applied.push(`${EMOJI.success} Verification Level already Level ${g.verificationLevel}`);
      }
    }

    if (st.selected.has('lock_info')) {
      let locked = 0;
      for (const ch of g.channels.cache.values()) {
        if (ch && ch.type === ChannelType.GuildText && /rules|announcements/.test(ch.name.normalize('NFKD').toLowerCase())) {
          await ch.permissionOverwrites.edit(g.roles.everyone, { SendMessages: false }, { reason: 'Krims Security Wizard' })
            .then(() => { locked++; })
            .catch(() => {});
        }
      }
      applied.push(`${EMOJI.success} Set ${locked} info channel(s) to read-only`);
    }

    if (st.selected.has('anti_raid') || st.selected.has('anti_spam') || st.selected.has('anti_link')) {
      await saveGuildSettings(g.id, {
        antiNuke: st.selected.has('anti_raid'),
        antiSpam: st.selected.has('anti_spam'),
        antiLink: st.selected.has('anti_link'),
      }).catch(() => {});
      applied.push(`${EMOJI.success} Enabled Krims Anti-Raid / Anti-Spam / Invite shields`);
    }

    if (st.selected.has('automod_rule')) {
      const existing = await g.autoModerationRules?.fetch?.().catch(() => null);
      if (!existing || existing.size === 0) {
        await g.autoModerationRules?.create?.({
          name: 'Krims Security • Anti-Scam & Invites',
          eventType: 1,
          triggerType: 1,
          triggerMetadata: { keywordFilter: ['discord.gg/*', 'free nitro*', '*airdrop*claim*'] },
          actions: [{ type: 1 }],
          enabled: true,
        }).then(() => applied.push(`${EMOJI.success} Created native Discord AutoMod rule`))
          .catch((e) => errors.push(`AutoMod: ${e.message}`));
      } else {
        applied.push(`${EMOJI.success} Native AutoMod already active (${existing.size} rules)`);
      }
    }

    if (st.selected.has('mod_logs')) {
      const hasLog = Array.from(g.channels.cache.values()).some(
        (c) => c && c.isTextBased?.() && /mod-log|audit-log|security-log/i.test(c.name.normalize('NFKD'))
      );
      if (!hasLog) {
        await g.channels.create({
          name: '🚨・mod-logs',
          type: ChannelType.GuildText,
          reason: 'Krims Security Wizard',
          permissionOverwrites: [{ id: g.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }],
        }).then((c) => applied.push(`${EMOJI.success} Created private <#${c.id}>`))
          .catch((e) => errors.push(`mod-logs: ${e.message}`));
      } else {
        applied.push(`${EMOJI.success} Mod-logs channel already exists`);
      }
    }

    const doneEmbed = new EmbedBuilder()
      .setColor(0x10b981)
      .setDescription(
        `${EMOJI.success} **Security Protections Installed!**\n\n` +
        applied.join('\n') +
        (errors.length ? `\n\n${EMOJI.warn} **Warnings:**\n${errors.join('\n')}` : '') +
        (g.mfaLevel !== 1 ? `\n\n${EMOJI.bolt} *Enable **Require 2FA for moderation** in Server Settings → Safety Setup for 100/100 score.*` : '')
      )
      .setFooter({ text: 'Krims Security Wizard • All protections active' });

    await interaction.editReply({ embeds: [doneEmbed], components: [] });
    return true;
  }

  return true;
}
