process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const { meetsSpamThreshold, spamKey } = require("./spam");

test("spam keys are stable when attachment order changes", () => {
  const first = {
    author: { id: "user-1" },
    content: "repeated",
    attachments: new Map([
      ["a", { url: "https://example.test/a" }],
      ["b", { url: "https://example.test/b" }]
    ])
  };
  const second = {
    ...first,
    attachments: new Map([
      ["b", { url: "https://example.test/b" }],
      ["a", { url: "https://example.test/a" }]
    ])
  };

  assert.equal(spamKey(first), spamKey(second));
});

test("spam threshold requires three distinct channels", () => {
  assert.equal(
    meetsSpamThreshold([
      { channelId: "channel-1" },
      { channelId: "channel-2" },
      { channelId: "channel-3" }
    ]),
    true
  );
  assert.equal(
    meetsSpamThreshold([
      { channelId: "channel-1" },
      { channelId: "channel-1" },
      { channelId: "channel-1" },
      { channelId: "channel-2" }
    ]),
    false
  );
});