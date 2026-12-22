// A small goscrape database: three sellers, Mobile Legends and PGR snapshots, stored the way the website saves them
// (items_json as scraped, some with a listed price the checkout fee is worked out from, some legacy totals).
export const ELITE = "2382356";
export const INBLACK = "5105106";
export const THIRD = "777";

const item = (itemName: string, diamonds: number | string, listedPrice: string | null, price: string, extra: Record<string, unknown> = {}) => ({
  itemName,
  imageUrl: `https://img.example/${encodeURIComponent(itemName)}.png`,
  listingUrl: `https://www.kaleoz.com/item/${encodeURIComponent(itemName)}`,
  ...(listedPrice === null ? {} : { listedPrice }),
  price,
  diamonds: String(diamonds),
  pricePerDiamond: (Number(price) / Number(diamonds)).toFixed(6),
  page: 1,
  ...extra,
});

/** Elitedias, two days ago: the baseline. */
const eliteOld = [
  item("Mobile Legends 11 Diamonds (GL)", 11, "0.20", "0.44"),
  item("Mobile Legends 56 Diamonds (GL)", 56, "0.95", "1.22"),
  item("Mobile Legends 86 Diamonds (GL)", 86, "1.40", "1.70"),
  item("Mobile Legends 172 Diamonds (GL)", 172, "2.90", "3.26"),
  item("Mobile Legends 514 Diamonds (GL)", 514, "8.10", "8.70"),
];

/** Elitedias, now: some prices moved, a weekly pass, a regional listing, a big pack, one listing without its link. */
const eliteNew = [
  item("Mobile Legends 11 Diamonds (GL)", 11, "0.19", "0.43"),
  item("Mobile Legends 56 Diamonds (GL)", 56, "0.99", "1.27"),
  item("Mobile Legends 86 Diamonds (GL)", 86, "1.35", "1.64", { listingUrl: null }),
  item("Mobile Legends 172 Diamonds (GL)", 172, "2.90", "3.26"),
  item("Mobile Legends 514 Diamonds (GL)", 514, "7.90", "8.50"),
  item("Mobile Legends Weekly Diamond Pass (GL)", 220, "1.50", "1.80"),
  item("Mobile Legends 86 Diamonds INDONESIA ONLY", 86, "1.00", "1.28"),
  item("Mobile Legends 2195 Diamonds (GL)", 2195, "30.00", "31.61"),
  // Only its region says it's regional: the name alone passes for global.
  item("Weekly Diamond Pass Indonesia", 220, "1.20", "1.47", { region: "Indonesia" }),
];

/** InblackmTH: a legacy snapshot (no listed price: its totals are kept as they are). */
const inblack = [
  item("MLBB 11 Diamonds", 11, null, "0.30"),
  item("MLBB 56 Diamonds", 56, null, "1.30"),
  item("MLBB 86 Diamonds", 86, null, "1.60"),
  item("MLBB 257 Diamonds", 257, null, "4.60"),
  item("MLBB 514 Diamonds", 514, null, "9.40"),
];

const pgr = [
  item("Punishing: Gray Raven 60 RC", "N/A", "0.80", "1.07", { pricePerDiamond: "N/A" }),
  item("Punishing: Gray Raven 300 RC", "N/A", "4.00", "4.41", { pricePerDiamond: "N/A" }),
];

export function seed() {
  return {
    sellers: [
      { seller_id: ELITE, name: "Elitedias", added_at: "2026-09-01T10:00:00.000Z" },
      { seller_id: INBLACK, name: "InblackmTH", added_at: "2026-09-02T10:00:00.000Z" },
      { seller_id: THIRD, name: "Third", added_at: "2026-09-03T10:00:00.000Z" },
    ],
    snapshots: [
      { id: 1, seller_id: ELITE, game_id: "130", game_name: "Mobile Legends: Bang Bang", label: "14-11-2026 : 15-07", created_at: "2026-11-14T15:07:00.000Z", items_json: eliteOld },
      { id: 2, seller_id: ELITE, game_id: "130", game_name: "Mobile Legends: Bang Bang", label: "16-11-2026 : 10-00", created_at: "2026-11-16T10:00:00.000Z", items_json: eliteNew },
      // Imported later, scraped earlier: the label decides its place, as on the website.
      { id: 3, seller_id: ELITE, game_id: "130", game_name: "Mobile Legends: Bang Bang", label: "01-10-2026 : 09-00", created_at: "2026-11-16T11:00:00.000Z", items_json: eliteOld },
      { id: 4, seller_id: INBLACK, game_id: "130", game_name: "Mobile Legends: Bang Bang", label: "15-11-2026 : 20-30", created_at: "2026-11-15T20:30:00.000Z", items_json: inblack },
      // From before snapshots had a game: read as Mobile Legends, but a game filter skips it, as on the website.
      { id: 6, seller_id: INBLACK, game_id: null, game_name: null, label: "10-11-2026 : 08-00", created_at: "2026-11-10T08:00:00.000Z", items_json: inblack },
      { id: 5, seller_id: ELITE, game_id: "525", game_name: "Punishing: Gray Raven", label: "16-11-2026 : 10-05", created_at: "2026-11-16T10:05:00.000Z", items_json: pgr },
    ],
    scrape_jobs: [
      {
        id: 40,
        status: "done",
        game_id: "130",
        seller_ids: [ELITE, INBLACK],
        progress: {
          pagesDone: 6,
          pagesTotal: 6,
          sellers: [
            { sellerId: ELITE, name: "Elitedias", status: "done", page: 4, totalPages: 4, items: 8, snapshotId: 2, error: null },
            { sellerId: INBLACK, name: "InblackmTH", status: "failed", page: 1, totalPages: 2, items: 0, snapshotId: null, error: "timeout" },
          ],
        },
        requested_by: "web",
        attempts: 1,
        error: "1 of 2 sellers failed.",
        created_at: "2026-11-16T09:58:00.000Z",
        started_at: "2026-11-16T09:58:30.000Z",
        finished_at: "2026-11-16T10:00:10.000Z",
        updated_at: "2026-11-16T10:00:10.000Z",
      },
    ],
  };
}
