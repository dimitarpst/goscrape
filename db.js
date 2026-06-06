require("dotenv").config();

const { createClient } = require("@supabase/supabase-js");

const DEFAULT_SELLER_ID = "2382356";
const DEFAULT_SELLERS = [
    { seller_id: DEFAULT_SELLER_ID, name: "Elitedias" },
    { seller_id: "5105106", name: "InblackmTH" }
];

let supabase;

function getClient() {
    if (!supabase) {
        const url = process.env.SUPABASE_URL;
        const key =
            process.env.SUPABASE_KEY ||
            process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!url || !key) {
            throw new Error(
                "Missing SUPABASE_URL or SUPABASE_KEY. Copy .env.example to .env and add your Supabase credentials."
            );
        }

        supabase = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false }
        });
    }

    return supabase;
}

function normalizeItems(items) {
    return items.map((item) => ({
        itemName: item.itemName,
        listedPrice: item.listedPrice ?? item.price,
        serviceFee: item.serviceFee ?? "0.00",
        price: String(item.price),
        diamonds: item.diamonds != null ? String(item.diamonds) : "N/A",
        pricePerDiamond: item.pricePerDiamond != null ? String(item.pricePerDiamond) : "N/A",
        page: Number(item.page) || 0
    }));
}

function mapSeller(row) {
    return {
        sellerId: row.seller_id,
        name: row.name,
        addedAt: row.added_at
    };
}

function parseSnapshotLabel(label) {
    const match = label.match(
        /^(\d{2})-(\d{2})-(\d{4})\s*:\s*(\d{2})[-:](\d{2})(?:[-:](\d{2}))?$/
    );
    if (!match) return null;

    const [, dd, mm, yyyy, hh, min, sec] = match;
    const date = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(min),
        Number(sec ?? 0)
    );

    return Number.isNaN(date.getTime()) ? null : date;
}

function snapshotSortTime(row) {
    const fromLabel = parseSnapshotLabel(row.label);
    if (fromLabel) return fromLabel.getTime();
    const fromCreated = new Date(row.created_at).getTime();
    return Number.isNaN(fromCreated) ? 0 : fromCreated;
}

function mapSnapshotSummary(row) {
    return {
        id: row.id,
        sellerId: row.seller_id,
        label: row.label,
        createdAt: row.created_at
    };
}

async function ensureDefaultSeller() {
    const { error } = await getClient()
        .from("sellers")
        .upsert(DEFAULT_SELLERS, { onConflict: "seller_id" });

    if (error) throw error;
}

async function ensureSellerExists(sellerId) {
    const existing = await getSeller(sellerId);
    if (!existing) {
        await addSeller(sellerId, `Seller ${sellerId}`);
    }
}

async function initDb() {
    getClient();
    await ensureDefaultSeller();
}

async function listSellers() {
    const { data, error } = await getClient()
        .from("sellers")
        .select("seller_id, name, added_at")
        .order("added_at", { ascending: true });

    if (error) throw error;
    return (data ?? []).map(mapSeller);
}

async function addSeller(sellerId, name) {
    const { error } = await getClient()
        .from("sellers")
        .upsert(
            { seller_id: sellerId, name },
            { onConflict: "seller_id" }
        );

    if (error) throw error;
    return getSeller(sellerId);
}

async function getSeller(sellerId) {
    const { data, error } = await getClient()
        .from("sellers")
        .select("seller_id, name, added_at")
        .eq("seller_id", sellerId)
        .maybeSingle();

    if (error) throw error;
    return data ? mapSeller(data) : null;
}

async function removeSeller(sellerId) {
    const { error } = await getClient()
        .from("sellers")
        .delete()
        .eq("seller_id", sellerId);

    if (error) throw error;
}

async function listSnapshots(sellerId) {
    const { data, error } = await getClient()
        .from("snapshots")
        .select("id, seller_id, label, created_at")
        .eq("seller_id", sellerId)
        .order("created_at", { ascending: false });

    if (error) throw error;
    return (data ?? [])
        .map(mapSnapshotSummary)
        .sort((a, b) => {
            const rowA = { label: a.label, created_at: a.createdAt };
            const rowB = { label: b.label, created_at: b.createdAt };
            const diff = snapshotSortTime(rowB) - snapshotSortTime(rowA);
            if (diff !== 0) return diff;
            return b.id - a.id;
        });
}

async function getSnapshot(snapshotId) {
    const { data, error } = await getClient()
        .from("snapshots")
        .select("id, seller_id, label, items_json, created_at")
        .eq("id", snapshotId)
        .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    return {
        id: data.id,
        sellerId: data.seller_id,
        label: data.label,
        createdAt: data.created_at,
        items: normalizeItems(data.items_json)
    };
}

async function saveSnapshot(sellerId, items) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    const label = `${dd}-${mm}-${yyyy} : ${hh}-${min}`;
    const normalized = normalizeItems(items);

    const { data, error } = await getClient()
        .from("snapshots")
        .insert({
            seller_id: sellerId,
            label,
            items_json: normalized
        })
        .select("id, created_at")
        .single();

    if (error) throw error;

    return {
        id: data.id,
        label,
        createdAt: data.created_at,
        itemCount: normalized.length
    };
}

async function importSnapshots(sellerId, snapshots) {
    await ensureSellerExists(sellerId);

    const rows = [];

    for (const snapshot of snapshots) {
        if (!Array.isArray(snapshot.items) || snapshot.items.length === 0) continue;

        let label = snapshot.timestamp;
        if (!label && snapshot.key) {
            label = snapshot.key.replace(/^data_\d+_/, "").replace(/^data_/, "");
        }
        if (!label) continue;

        rows.push({
            seller_id: sellerId,
            label,
            items_json: normalizeItems(snapshot.items)
        });
    }

    if (rows.length === 0) return 0;

    const { data, error } = await getClient()
        .from("snapshots")
        .upsert(rows, { onConflict: "seller_id,label", ignoreDuplicates: true })
        .select("id");

    if (error) throw error;
    return data?.length ?? 0;
}

function parseImportPayload(raw) {
    const parsed = JSON.parse(raw);

    if (Array.isArray(parsed)) {
        return parsed.map((entry) => {
            if (Array.isArray(entry)) return { items: entry };
            if (entry?.items) return entry;
            throw new Error("Invalid snapshot entry in import file");
        });
    }

    if (parsed?.snapshots) return parsed.snapshots;

    if (parsed && typeof parsed === "object") {
        return Object.entries(parsed).map(([key, value]) => ({
            key,
            items: value
        }));
    }

    throw new Error("Import file must be a JSON array or object");
}

module.exports = {
    initDb,
    listSellers,
    addSeller,
    getSeller,
    removeSeller,
    listSnapshots,
    getSnapshot,
    saveSnapshot,
    importSnapshots,
    parseImportPayload,
    DEFAULT_SELLER_ID
};
