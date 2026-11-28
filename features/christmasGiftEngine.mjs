import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import crypto from 'crypto';

const FOUNDER_ID = '1414143825538191373';

const XMAS_CATALOG = {
  pro_30d: {
    name: 'Pro Fleet Pass (30 Days)',
    price: '$4.99',
    prefix: 'XMASPRO',
    description: '5 Custom Bot slots, dedicated shards & 3.0x XP multiplier for 30 days.',
  },
  premium_7d: {
    name: 'Premium Sprint Pass (7 Days)',
    price: '$1.99',
    prefix: 'XMASSPR',
    description: '7 days of Priority Neural Compute & 3.0x XP boost.',
  },
  enterprise_life: {
    name: 'Enterprise Lifetime Pass',
    price: '$14.99',
    prefix: 'XMASLIFE',
    description: 'Unlimited Custom Bot Fleet & lifetime Enterprise perks.',
  },
  kr_8000: {
    name: '8,000 KR Christmas Pack',
    price: '$4.99',
    prefix: 'XMASKR8',
    description: '8,000 Krims Rewards (KR) credited to your friend’s vault.',
  },
  kr_25000: {
    name: '25,000 KR Mega Christmas Pack',
    price: '$14.99',
    prefix: 'XMASKR25',
    description: '25,000 Krims Rewards (KR) credited to your friend’s vault.',
  },
};

export function isChristmasSeason() {
  if (process.env.CHRISTMAS_GIFT_FORCE === 'true') return true;
  const now = new Date();
  return now.getUTCMonth() === 11; // December (0-indexed: 11 = Dec)
}

export async function handleXmasGiftCommand(interaction) {
  const recipient = interaction.options.getUser('user', true);
  const itemKey = interaction.options.getString('item', true);
  const note = (interaction.options.getString('note') || 'Merry Christmas! 🎄').trim();
  const instantDeliver = interaction.options.getBoolean('instant_deliver') || false;

  if (!isChristmasSeason() && interaction.user.id !== FOUNDER_ID) {
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xef4444)
          .setTitle('🎄 Christmas-Only Event')
          .setDescription(
            '`/xmasgift` is only available during **Christmas Season (Dec 1 – Dec 31)**!\nCome back in December to gift Pro, Premium, or KR bundles to friends.'
          )
          .setTimestamp(),
      ],
      ephemeral: true,
    });
  }

  if (recipient.bot) {
    return interaction.reply({ content: '❌ You cannot send a Christmas gift to a bot account.', ephemeral: true });
  }

  const item = XMAS_CATALOG[itemKey] || XMAS_CATALOG.pro_30d;

  // Founder instant gift delivery option (for official giveaways/testing)
  if (instantDeliver && interaction.user.id === FOUNDER_ID) {
    const seg1 = crypto.randomBytes(3).toString('hex').toUpperCase();
    const seg2 = crypto.randomBytes(3).toString('hex').toUpperCase();
    const giftCode = `KRIMS-${item.prefix}-${seg1}-${seg2}`;

    await recipient
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0x10b981)
            .setTitle(`🎄 You Received a Christmas Gift from ${interaction.user.username}!`)
            .setDescription(
              `**Gift:** 🎁 **${item.name}**\n` +
              `**Message:** *"${note}"*\n\n` +
              `**Gift Key:**\n\`\`\`${giftCode}\`\`\`\n` +
              `Activate with \`/premium activate key:${giftCode}\` or on https://www.krims-code.net/rewards`
            )
            .setTimestamp(),
        ],
      })
      .catch(() => {});

    return interaction.reply({
      content: `🎄 **Founder Christmas Gift Delivered!** Sent **${item.name}** (\`${giftCode}\`) to <@${recipient.id}>.`,
      ephemeral: true,
    });
  }

  const checkoutUrl = `https://www.krims-code.net/rewards?gift_to=${encodeURIComponent(recipient.id)}&item=${encodeURIComponent(itemKey)}`;

  const embed = new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle('🎄 Christmas Gift Checkout')
    .setDescription(
      `**Recipient:** <@${recipient.id}>\n` +
      `**Gift:** 🎁 **${item.name}** (\`${item.price}\`)\n` +
      `**Details:** ${item.description}\n` +
      `**Holiday Note:** *"${note}"*\n\n` +
      `Click **Complete Gift Purchase** below to pay & send this gift to <@${recipient.id}>!`
    )
    .setFooter({ text: 'Krims Code Christmas Event • Dec 1 – Dec 31 Only' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel(`🎁 Buy & Gift (${item.price})`)
      .setStyle(ButtonStyle.Link)
      .setURL(checkoutUrl)
  );

  return interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
}
