const axios = require("axios");
const { JSDOM } = require("jsdom");

const SELLER_ID = "2382356";
const ML_GID = "130";
const BASE = "https://www.kaleoz.com";

function analyzeHtml(html) {
    const { document } = new JSDOM(html).window;
    const items = [...document.querySelectorAll(".item_name")].map((node) =>
        node.textContent.trim(),
    );
    return {
        productCount: items.length,
        samples: items.slice(0, 5),
        totalPages: document.querySelector(".total_page")?.textContent?.trim() ?? null,
        isEmpty: html.includes('id="product_list_empty"'),
    };
}

async function postAjax(path, data, cookies) {
    const response = await axios.post(`${BASE}${path}`, new URLSearchParams(data).toString(), {
        headers: {
            "User-Agent": "Mozilla/5.0",
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "X-Requested-With": "XMLHttpRequest",
            Cookie: cookies,
            Referer: `${BASE}/seller/stores?seller_id=${SELLER_ID}`,
        },
        responseType: "text",
        validateStatus: () => true,
    });

    return {
        status: response.status,
        ...analyzeHtml(response.data),
        length: response.data.length,
        preview: response.data.slice(0, 200),
    };
}

async function main() {
    const initial = await axios.get(`${BASE}/seller/stores?seller_id=${SELLER_ID}&page=1`, {
        headers: { "User-Agent": "Mozilla/5.0" },
    });
    const cookies = (initial.headers["set-cookie"] ?? [])
        .map((c) => c.split(";")[0])
        .join("; ");

    console.log("All games page 1:", analyzeHtml(initial.data));

    const storePayload = {
        gid: ML_GID,
        seller_id: SELLER_ID,
        category_name: 0,
        sort: "price|asc",
        page: 1,
        keyword: "",
    };

    console.log("\nPOST /ajax/seller-store (ML filter):", storePayload);
    console.log(await postAjax("/ajax/seller-store", storePayload, cookies));

    console.log("\nPOST /ajax/show_seller_servers:");
    console.log(
        await postAjax(
            "/ajax/show_seller_servers",
            { gid: ML_GID, seller_id: SELLER_ID },
            cookies,
        ),
    );

    for (const page of [1, 2, 12]) {
        const result = await postAjax(
            "/ajax/seller-store",
            { ...storePayload, page },
            cookies,
        );
        console.log(`\nML page ${page}:`, {
            productCount: result.productCount,
            totalPages: result.totalPages,
            samples: result.samples?.slice(0, 2),
        });
    }
}

main().catch(console.error);
