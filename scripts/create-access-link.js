require("dotenv").config({ quiet: true });
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { hashToken } = require("../inviteAccess");

const dataDir = path.join(__dirname, "..", "data");
const file = path.join(dataDir, "access-links.json");
const entries = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
const token = randomBytes(32).toString("base64url");
entries.push({ name: process.argv[2] || "Friend", token, hash: hashToken(token) });
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(entries, null, 2));
const origin = process.env.PUBLIC_ORIGIN || "https://scrape.govrse.app";
fs.writeFileSync(path.join(dataDir, "access-links.md"), entries.map((entry) =>
    `- [${entry.name.replace(/[\[\]\\]/g, "")}](${origin}/invite#${entry.token})`
).join("\n") + "\n");
console.log(`Saved the private links to data/access-links.md.`);
console.log(`ACCESS_LINK_HASHES=${entries.map((entry) => entry.hash).join(",")}`);
