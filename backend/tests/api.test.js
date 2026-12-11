// Automated API tests: the real Express app runs on a free port with a
// throwaway data folder, and each test sends HTTP requests to it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, stop, api, readJson, writeJson } = require("./helpers");

const tomorrow = new Date(Date.now() + 86400000);
const deadline = tomorrow.toISOString();
const pickupDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

const s = {};   // tokens and ids shared between the tests, in order

test.before(start);
test.after(stop);

async function login(email, password) {
    const r = await api("POST", "/login", { email, password });
    assert.equal(r.status, 200);
    return r.body.token;
}

// ---------- Accounts and roles (FR-1, FR-2, FR-3, NFR-3) ----------

test("AT-01 first-run setup creates the Administrator, then closes", async () => {
    assert.equal((await api("POST", "/setup/admin", { name: "Sara Ahmed", email: "admin@test.com", password: "short" })).status, 400);
    assert.equal((await api("POST", "/setup/admin", { name: "Sara Ahmed", email: "admin@test.com", password: "Admin2026!" })).status, 201);
    assert.equal((await api("POST", "/setup/admin", { name: "Other", email: "x@test.com", password: "Admin2026!" })).status, 403);
    s.admin = await login("admin@test.com", "Admin2026!");
});

test("AT-02 sign-up allows only Customer and Business Owner", async () => {
    assert.equal((await api("POST", "/register", { name: "Fatima Ali", email: "owner@test.com", password: "Owner2026!", accountType: "BusinessOwner" })).status, 201);
    assert.equal((await api("POST", "/register", { name: "Noor Saleh", email: "noor@test.com", password: "Noor2026!" })).status, 201);
    assert.equal((await api("POST", "/register", { name: "Huda K", email: "huda@test.com", password: "Huda2026!" })).status, 201);
    assert.equal((await api("POST", "/register", { name: "Bad", email: "bad@test.com", password: "Bad20266!", accountType: "Administrator" })).status, 400);
    assert.equal((await api("POST", "/register", { name: "Dup", email: "noor@test.com", password: "Noor2026!" })).status, 400);
});

test("AT-03 login refuses a wrong password and missing fields", async () => {
    assert.equal((await api("POST", "/login", { email: "noor@test.com", password: "wrong-pass" })).status, 401);
    assert.equal((await api("POST", "/login", { email: "noor@test.com" })).status, 400);
    s.owner = await login("owner@test.com", "Owner2026!");
    s.noor = await login("noor@test.com", "Noor2026!");
    s.huda = await login("huda@test.com", "Huda2026!");
    const users = readJson("users");
    s.ownerId = users.find(u => u.email === "owner@test.com").id;
    s.noorId = users.find(u => u.email === "noor@test.com").id;
    s.hudaId = users.find(u => u.email === "huda@test.com").id;
});

test("AT-04 passwords are stored hashed, never as plain text", () => {
    const raw = JSON.stringify(readJson("users"));
    assert.ok(!raw.includes("Noor2026!"));
});

test("AT-05 role checks: a Customer cannot use Administrator or Owner routes", async () => {
    assert.equal((await api("GET", "/users", undefined, s.noor)).status, 403);
    assert.equal((await api("POST", "/owner/staff", { name: "X", email: "x@x.com", password: "Xx123456!" }, s.noor)).status, 403);
    assert.equal((await api("GET", "/users")).status, 403);
});

test("AT-06 Business Owner creates a Kitchen Staff login", async () => {
    const r = await api("POST", "/owner/staff", { name: "Yusuf Kamal", email: "staff@test.com", password: "Staff2026!" }, s.owner);
    assert.equal(r.status, 201);
    s.staff = await login("staff@test.com", "Staff2026!");
});

test("AT-07 Administrator lists users and changes a role", async () => {
    const r = await api("GET", "/users", undefined, s.admin);
    assert.equal(r.status, 200);
    assert.ok(r.body.length >= 5);
    assert.equal((await api("PUT", "/admin/users/" + s.hudaId, { isActive: false }, s.admin)).status, 200);
    assert.equal((await api("PUT", "/admin/users/" + s.hudaId, { isActive: true }, s.admin)).status, 200);
});

test("AT-08 logout ends the session on the server", async () => {
    const t = await login("huda@test.com", "Huda2026!");
    assert.equal((await api("POST", "/logout", undefined, t)).status, 200);
    assert.equal((await api("GET", "/notifications", undefined, t)).status, 403);
});

// ---------- Products, batches, slots (FR-4, FR-5, FR-12, FR-13) ----------

test("AT-09 owner adds a product; another owner's id is refused", async () => {
    const product = {
        ownerId: s.ownerId, name: "Brownies", description: "Fudgy", isAvailable: true,
        variants: [{ id: 1, name: "Box of 6", price: 4.5, quantity: 20 }]
    };
    const r = await api("POST", "/products", product, s.owner);
    assert.equal(r.status, 201);
    s.productId = r.body.product.id;
    assert.equal((await api("POST", "/products", { ...product, ownerId: 999 }, s.owner)).status, 403);
    assert.equal((await api("POST", "/products", { ownerId: s.ownerId }, s.owner)).status, 400);
});

test("AT-10 batch rules: deadline must be before pickup", async () => {
    const bad = { ownerId: s.ownerId, name: "Bad", products: [{ productId: s.productId, variantId: 1, maxQuantity: 10 }],
        orderDeadline: deadline, pickupDate: "2020-01-01" };
    assert.equal((await api("POST", "/batches", bad, s.owner)).status, 400);
    const r = await api("POST", "/batches", { ...bad, name: "Weekend Bake", pickupDate }, s.owner);
    assert.equal(r.status, 201);
    assert.equal(r.body.batch.status, "Open");
    s.batchId = r.body.batch.id;
});

test("AT-11 pickup slots: overlap refused, one-order slot created", async () => {
    const slot = { ownerId: s.ownerId, batchId: s.batchId, date: pickupDate, startTime: "12:00", endTime: "12:30", maxOrders: 1 };
    const r = await api("POST", "/pickupSlots", slot, s.owner);
    assert.equal(r.status, 201);
    s.slotId = (r.body.slot || r.body).id;
    assert.equal((await api("POST", "/pickupSlots", { ...slot, startTime: "12:15", endTime: "12:45" }, s.owner)).status, 400);
    const r2 = await api("POST", "/pickupSlots", { ...slot, startTime: "13:00", endTime: "13:30", maxOrders: 5 }, s.owner);
    assert.equal(r2.status, 201);
    s.slot2Id = (r2.body.slot || r2.body).id;
});

// ---------- Ordering (FR-7 to FR-13, FR-21) ----------

test("AT-12 customer cannot order for someone else", async () => {
    const r = await api("POST", "/orders", { customerId: s.hudaId, batchId: s.batchId, pickupSlotId: s.slotId,
        items: [{ productId: s.productId, variantId: 1, quantity: 1 }] }, s.noor);
    assert.equal(r.status, 403);
});

test("AT-13 order rules: empty cart and too many items are refused", async () => {
    const base = { customerId: s.noorId, batchId: s.batchId, pickupSlotId: s.slotId };
    assert.equal((await api("POST", "/orders", { ...base, items: [] }, s.noor)).status, 400);
    assert.equal((await api("POST", "/orders", { ...base, items: [{ productId: s.productId, variantId: 1, quantity: 99 }] }, s.noor)).status, 400);
});

test("AT-14 valid order is placed, paid (simulated) and gets a pickup code", async () => {
    const r = await api("POST", "/orders", { customerId: s.noorId, batchId: s.batchId, pickupSlotId: s.slotId,
        items: [{ productId: s.productId, variantId: 1, quantity: 2 }] }, s.noor);
    assert.equal(r.status, 201);
    assert.equal(r.body.status, "Confirmed");
    assert.equal(r.body.totalAmount, 9);
    assert.equal(r.body.paymentStatus, "Paid (Simulated)");
    s.orderId = r.body.id;
    s.pickupCode = r.body.pickupCode;
});

test("AT-15 a full pickup slot is refused (FR-13)", async () => {
    const r = await api("POST", "/orders", { customerId: s.hudaId, batchId: s.batchId, pickupSlotId: s.slotId,
        items: [{ productId: s.productId, variantId: 1, quantity: 1 }] }, s.huda);
    assert.equal(r.status, 400);
    assert.equal(r.body.error, "Pickup slot is unavailable");
});

test("AT-16 customers see only their own order history (FR-16)", async () => {
    const mine = await api("GET", "/customers/" + s.noorId + "/orders", undefined, s.noor);
    assert.equal(mine.status, 200);
    assert.equal(mine.body.length, 1);
    assert.equal((await api("GET", "/customers/" + s.noorId + "/orders", undefined, s.huda)).status, 403);
});

test("AT-17 owner dashboard lists the order (FR-17)", async () => {
    const r = await api("GET", "/owners/" + s.ownerId + "/orders", undefined, s.owner);
    assert.equal(r.status, 200);
    assert.equal(JSON.stringify(r.body).includes('"id":' + s.orderId), true);
});

// ---------- Status workflow and pickup (FR-14, FR-15, FR-25) ----------

test("AT-18 status cannot skip a step or be set to Collected directly", async () => {
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Ready" }, s.staff)).status, 400);
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Collected" }, s.staff)).status, 400);
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Preparing" }, s.noor)).status, 403);
});

test("AT-19 pickup code is refused before the order is Ready", async () => {
    assert.equal((await api("POST", "/pickup/verify", { pickupCode: s.pickupCode }, s.staff)).status, 400);
});

test("AT-20 kitchen moves the order Confirmed -> Preparing -> Ready", async () => {
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Preparing" }, s.staff)).status, 200);
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Ready" }, s.staff)).status, 200);
    const notes = await api("GET", "/notifications", undefined, s.noor);
    assert.ok(notes.body.length >= 1);
});

test("AT-21 wrong pickup code refused; right code collects once only", async () => {
    assert.equal((await api("POST", "/pickup/verify", { pickupCode: "wrongcode" }, s.staff)).status, 404);
    assert.equal((await api("POST", "/pickup/verify", { pickupCode: s.pickupCode }, s.staff)).status, 200);
    assert.equal((await api("POST", "/pickup/verify", { pickupCode: s.pickupCode }, s.staff)).status, 400);
    assert.equal(readJson("orders").find(o => o.id === s.orderId).status, "Collected");
});

// ---------- Cancelling (FR-11) and duplicates (FR-21) ----------

test("AT-22 cancelling an order releases its slot place", async () => {
    const r = await api("POST", "/orders", { customerId: s.hudaId, batchId: s.batchId, pickupSlotId: s.slot2Id,
        items: [{ productId: s.productId, variantId: 1, quantity: 1 }] }, s.huda);
    assert.equal(r.status, 201);
    const before = readJson("pickupSlots").find(x => x.id === s.slot2Id).reservedOrders;
    assert.equal((await api("PUT", "/orders/" + r.body.id + "/cancel", {}, s.huda)).status, 200);
    const after = readJson("pickupSlots").find(x => x.id === s.slot2Id).reservedOrders;
    assert.equal(after, before - 1);
    assert.equal(readJson("orders").find(o => o.id === r.body.id).status, "Cancelled");
});

test("AT-23 two orders sent at the same moment cannot both take a 1-order slot", async () => {
    const slot = await api("POST", "/pickupSlots", { ownerId: s.ownerId, batchId: s.batchId, date: pickupDate,
        startTime: "14:00", endTime: "14:30", maxOrders: 1 }, s.owner);
    const id = (slot.body.slot || slot.body).id;
    const body = (cid) => ({ customerId: cid, batchId: s.batchId, pickupSlotId: id,
        items: [{ productId: s.productId, variantId: 1, quantity: 1 }] });
    const [a, b] = await Promise.all([api("POST", "/orders", body(s.noorId), s.noor), api("POST", "/orders", body(s.hudaId), s.huda)]);
    assert.deepEqual([a.status, b.status].sort(), [201, 400]);
});

// ---------- Cross-business security (NFR-3) ----------

test("AT-24 a second business owner cannot read or change the first owner's data", async () => {
    await api("POST", "/register", { name: "Mariam B", email: "owner2@test.com", password: "Owner2026!", accountType: "BusinessOwner" });
    const other = await login("owner2@test.com", "Owner2026!");
    assert.equal((await api("GET", "/owners/" + s.ownerId + "/orders", undefined, other)).status, 403);
    assert.equal((await api("GET", "/reports/owner/" + s.ownerId, undefined, other)).status, 403);
    assert.equal((await api("PUT", "/products/" + s.productId, { name: "Hacked" }, other)).status, 403);
    assert.equal((await api("DELETE", "/products/" + s.productId, undefined, other)).status, 403);
});

test("AT-25 Administrator cannot delete a customer who has orders (409)", async () => {
    assert.equal((await api("DELETE", "/admin/users/" + s.noorId, undefined, s.admin)).status, 409);
});

test("AT-26 expired sessions are refused", async () => {
    const sessions = readJson("sessions");
    const mine = sessions.find(x => x.token === s.huda);
    mine.expiresAt = new Date(Date.now() - 1000).toISOString();
    writeJson("sessions", sessions);
    assert.equal((await api("GET", "/notifications", undefined, s.huda)).status, 403);
});
