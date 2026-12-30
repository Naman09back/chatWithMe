import { randomUUID as id } from "node:crypto";
export async function seed(db, user) {
  const team = [
    "Maya Chen",
    "Julian Park",
    "Sofia Reyes",
    "Noah Brooks",
    "Ava Wilson",
    "Ethan Cole",
  ].map((name) => ({ _id: id(), name }));
  await db.collection("users").insertMany(team);
  const space = {
    _id: id(),
    name: "Orbit Studio",
    owner: user._id,
    members: [user._id, ...team.map((x) => x._id)],
    channels: ["general", "design", "engineering", "random"],
  };
  await db.collection("spaces").insertOne(space);
  const rows = [
    [
      1,
      "Morning team! 👋 How’s everyone feeling about the launch this Friday?",
      { "👋": [2, 0, 3] },
    ],
    [2, "Looking good on my end. The new onboarding flow is live on staging."],
    [
      0,
      "Just wrapped up the visual direction for Orbit. What do you think?",
      { "🔥": [1, 2, 3, 4], "💜": [2, 3] },
      true,
    ],
    [3, "Love the colors! That gradient feels so much more like us. 🙌"],
    [1, "Agreed. Let’s use this for the launch page too.", { "👍": [0, 3] }],
  ];
  await db.collection("messages").insertMany(
    rows.map(([i, text, reactions = {}, art], index) => ({
      _id: id(),
      space: space._id,
      room: "general",
      author: team[i]._id,
      text,
      art: !!art,
      reactions: Object.fromEntries(
        Object.entries(reactions).map(([emoji, ids]) => [
          emoji,
          ids.map((x) => team[x]._id),
        ]),
      ),
      time: new Date(Date.now() - (rows.length - index) * 180000),
    })),
  );
}
