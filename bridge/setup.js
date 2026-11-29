const { ChannelType, Client, Events } = require("@fluxerjs/core");
const config = require("./config");
const { normalizeName } = require("./util");

async function main() {
  const client = await Client.fromDiscovery("https://fluxer.app");

  client.on(Events.Error, (err) => {
    console.error("⚠️ [gateway] error:", err.message);
  });

  try {
    await client.login(config.fluxerToken);
    const guild = await client.guilds.resolve(config.fluxerGuildId);
    const channels = await guild.fetchChannels();

    let category = channels.find(
      (channel) =>
        channel.id === config.createCategoryId &&
        channel.type === ChannelType.GuildCategory
    );

    if (!category) {
      category = channels.find(
        (channel) =>
          channel.type === ChannelType.GuildCategory &&
          normalizeName(channel.name) ===
            normalizeName(config.createCategoryName)
      );
    }

    if (!category) {
      throw new Error(
        `No encontré la categoría "${config.createCategoryName}" (${config.createCategoryId}) en Fluxer`
      );
    }

    const existing = new Map(
      channels
        .filter(
          (channel) =>
            channel.type === ChannelType.GuildText &&
            channel.parentId === category.id
        )
        .map((channel) => [normalizeName(channel.name), channel])
    );

    const created = [];
    const skipped = [];

    for (const name of config.createChannels) {
      const key = normalizeName(name);
      const found = existing.get(key);
      if (found) {
        skipped.push(found);
        continue;
      }

      const channel = await guild.createChannel({
        name,
        type: ChannelType.GuildText,
        parentId: category.id,
        nsfw: false,
        topic: null
      });
      created.push(channel);
      existing.set(key, channel);
    }

    console.log(`📁 Categoría: ${category.name} (${category.id})`);

    if (created.length) {
      console.log(
        `✅ Canales creados: ${created
          .map((channel) => `${channel.name} (${channel.id})`)
          .join(", ")}`
      );
    } else {
      console.log("ℹ️ No se creó ningún canal.");
    }

    if (skipped.length) {
      console.log(
        `ℹ️ Ya existían: ${skipped
          .map((channel) => `${channel.name} (${channel.id})`)
          .join(", ")}`
      );
    }
  } finally {
    await client.destroy();
  }
}

main().catch((err) => {
  console.error("⚠️ no pude preparar Fluxer:", err.message);
  process.exit(1);
});
