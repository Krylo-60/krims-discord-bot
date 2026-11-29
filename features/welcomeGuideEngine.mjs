import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} from 'discord.js';

const DEFAULT_RULES = [
  '1. **Be Respectful** — Treat everyone with respect. No harassment, hate speech, or toxicity.',
  '2. **No Spam or Self-Promo** — Avoid flooding chat, mass pings, or unsolicited advertising.',
  '3. **Keep It Safe (SFW)** — No NSFW, gore, malicious links, or scams.',
  '4. **Use Channels Properly** — Keep topics in their matching channels and follow staff instructions.',
  '5. **Follow Discord ToS** — All Discord Terms of Service and Community Guidelines apply.',
];

/**
 * Handles `/welcomeguide setup` and `/welcomeguide roles` slash commands.
 */
export async function handleWelcomeGuideCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/welcomeguide` can only be used inside a server.', ephemeral: true });
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({ content: '❌ You need **Administrator** permission to use `/welcomeguide`.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'setup';

  if (sub === 'roles') {
    const rawRoles = [
      interaction.options.getRole('role1'),
      interaction.options.getRole('role2'),
      interaction.options.getRole('role3'),
      interaction.options.getRole('role4'),
      interaction.options.getRole('role5'),
    ].filter(Boolean);

    const seen = new Set();
    const roles = [];
    for (const r of rawRoles) {
      if (r.id === interaction.guild.id || r.managed || seen.has(r.id)) continue;
      seen.add(r.id);
      roles.push(r);
    }

    if (roles.length === 0) {
      return interaction.reply({
        content: '❌ Please pick at least one assignable role (not `@everyone` or a bot-managed role).',
        ephemeral: true,
      });
    }

    const customTitle = interaction.options.getString('title')?.trim() || '🎭 Choose Your Roles';
    const roleLines = roles.map((r) => `• <@&${r.id}>`).join('\n');

    const embed = new EmbedBuilder()
      .setColor(0x00f2ff)
      .setTitle(customTitle.slice(0, 256))
      .setDescription(
        `Click the buttons below to **add** or **remove** your roles anytime:\n\n${roleLines}`
      )
      .setFooter({ text: `${interaction.guild.name} • Click a button to toggle` });

    const row = new ActionRowBuilder();
    for (const r of roles.slice(0, 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`krims_chooserole:${r.id}`)
          .setLabel(r.name.slice(0, 80))
          .setStyle(ButtonStyle.Secondary)
      );
    }

    await interaction.channel.send({ embeds: [embed], components: [row] });
    return interaction.reply({ content: '✅ Choose-Your-Role panel posted in this channel!', ephemeral: true });
  }

  // Default subcommand: setup (Welcome Guide + Rules + "I Agree" button)
  const verifiedRole = interaction.options.getRole('verified_role');
  const customGuide = interaction.options.getString('guide')?.trim();
  const customRulesRaw = interaction.options.getString('rules')?.trim();

  const guideText =
    customGuide ||
    `Welcome to **${interaction.guild.name}**! Here is how to get started:\n\n` +
      `• **1. Read the Rules** below and click **✅ I Agree** to unlock the server.\n` +
      `• **2. Pick Your Roles** in the role-selection channel to customize pings and access.\n` +
      `• **3. Say Hello** in general chat and check out announcements & bot commands!\n` +
      `• **4. Need Help?** Open a support ticket or ask a staff member anytime.`;

  const rulesList = customRulesRaw
    ? customRulesRaw
        .split('|')
        .map((s, idx) => `${idx + 1}. ${s.trim()}`)
        .filter((s) => s.length > 3)
        .join('\n')
    : DEFAULT_RULES.join('\n');

  const welcomeEmbed = new EmbedBuilder()
    .setColor(0x00f2ff)
    .setTitle(`👋 Welcome to ${interaction.guild.name}!`)
    .setDescription(guideText.slice(0, 4000));

  const rulesEmbed = new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle('📜 Server Rules & Agreement')
    .setDescription(
      `${rulesList.slice(0, 3800)}\n\n` +
        (verifiedRole
          ? `Click **✅ I Agree** below to accept the rules and receive <@&${verifiedRole.id}>.`
          : `Click **✅ I Agree** below to confirm you have read and accept the server rules.`)
    )
    .setFooter({ text: 'By clicking I Agree, you accept these server rules.' });

  const rolePart = verifiedRole && verifiedRole.id !== interaction.guild.id && !verifiedRole.managed ? verifiedRole.id : '0';
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`krims_agree_rules:${interaction.guild.id}:${rolePart}`)
      .setLabel('✅ I Agree')
      .setStyle(ButtonStyle.Success)
  );

  await interaction.channel.send({ embeds: [welcomeEmbed, rulesEmbed], components: [row] });
  return interaction.reply({ content: '✅ Welcome Guide & Rules ("I Agree") panel posted!', ephemeral: true });
}

/**
 * Handles `krims_agree_rules:...` and `krims_chooserole:...` button interactions.
 */
export async function handleWelcomeGuideButton(interaction) {
  if (!interaction.guild || !interaction.member) return false;
  const { customId } = interaction;

  if (customId.startsWith('krims_agree_rules:')) {
    const parts = customId.split(':');
    const roleId = parts[2];

    if (roleId && roleId !== '0') {
      if (interaction.member.roles.cache.has(roleId)) {
        await interaction.reply({
          content: `✅ You have already agreed to the rules and have <@&${roleId}>!`,
          ephemeral: true,
        });
        return true;
      }
      try {
        await interaction.member.roles.add(roleId, 'Agreed to Server Rules');
        await interaction.reply({
          content: `✅ Thanks for agreeing to the rules! You received <@&${roleId}>. Welcome to **${interaction.guild.name}**!`,
          ephemeral: true,
        });
      } catch (err) {
        await interaction.reply({
          content: `⚠️ Could not assign <@&${roleId}> (make sure my bot role is above it and I have Manage Roles permission).`,
          ephemeral: true,
        });
      }
      return true;
    }

    await interaction.reply({
      content: `✅ Thanks for agreeing to the rules! Welcome to **${interaction.guild.name}**!`,
      ephemeral: true,
    });
    return true;
  }

  if (customId.startsWith('krims_chooserole:')) {
    const roleId = customId.split(':')[1];
    const role = interaction.guild.roles.cache.get(roleId) || (await interaction.guild.roles.fetch(roleId).catch(() => null));
    if (!role) {
      await interaction.reply({ content: '❌ That role no longer exists in this server.', ephemeral: true });
      return true;
    }

    try {
      if (interaction.member.roles.cache.has(roleId)) {
        await interaction.member.roles.remove(roleId, 'Self-removed via Choose Role panel');
        await interaction.reply({ content: `🗑️ Removed <@&${roleId}> from your roles.`, ephemeral: true });
      } else {
        await interaction.member.roles.add(roleId, 'Self-assigned via Choose Role panel');
        await interaction.reply({ content: `✅ Added <@&${roleId}> to your roles!`, ephemeral: true });
      }
    } catch (err) {
      await interaction.reply({
        content: `⚠️ Could not update <@&${roleId}> (make sure my bot role is above it and I have Manage Roles permission).`,
        ephemeral: true,
      });
    }
    return true;
  }

  return false;
}
