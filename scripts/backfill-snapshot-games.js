// One-off: give old snapshots without a game (or with the wrong one) the game
// their listings belong to. This used to run on every server boot; new
// snapshots are saved with their game, so it only needs running once.
//
//   node scripts/backfill-snapshot-games.js

const db = require("../db");

db.backfillSnapshotGames()
    .then((ran) => {
        console.log(ran === false ? "Skipped: run the add-game-id migration first." : "Backfill done.");
    })
    .catch((error) => {
        console.error("Backfill failed:", error.message);
        process.exitCode = 1;
    });
