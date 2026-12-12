// Shared setup for the automated tests.
// Every test file gets its own empty data folder, so the real backend/data
// folder is never read or changed by the tests.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "batchbite-test-"));
process.env.BATCHBITE_DATA_DIR = dataDir;
process.env.BATCHBITE_NO_BROWSER = "1";

// Start from empty JSON files, not the sample data in data-template
for (const name of ["users", "products", "batches", "pickupSlots", "ingredients", "recipes",
    "orders", "productionTasks", "notifications", "stockHolds", "sessions"]) {
    fs.writeFileSync(path.join(dataDir, name + ".json"), "[]");
}

const server = require("../server");

let base = null;
let httpServer = null;

async function start() {
    await new Promise(resolve => {
        httpServer = server.app.listen(0, () => {
            base = "http://127.0.0.1:" + httpServer.address().port;
            resolve();
        });
    });
}

async function stop() {
    await new Promise(resolve => httpServer.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
}

// Sends one request to the API and returns { status, body }
async function api(method, url, body, token) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch(base + url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
}

function readJson(name) {
    return JSON.parse(fs.readFileSync(path.join(dataDir, name + ".json"), "utf8"));
}

function writeJson(name, data) {
    fs.writeFileSync(path.join(dataDir, name + ".json"), JSON.stringify(data, null, 2));
}

module.exports = { server, start, stop, api, readJson, writeJson };
