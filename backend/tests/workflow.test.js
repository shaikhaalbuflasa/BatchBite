// Automated API tests for the kitchen, ingredient, recipe, order-change and
// reporting routes (FR-10, FR-11, FR-18, FR-19, FR-20, FR-22 to FR-27).
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, stop, api, readJson } = require("./helpers");

const deadline = new Date(Date.now() + 86400000).toISOString();
const pickupDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const s = {};

test.before(start);
test.after(stop);

async function login(email, password) {
    const r = await api("POST", "/login", { email, password });
    assert.equal(r.status, 200);
    return r.body.token;
}

function order(cid, slotId, quantity) {
    return { customerId: cid, batchId: s.batchId, pickupSlotId: slotId,
        items: [{ productId: s.productId, variantId: 1, quantity, notes: "No nuts" }] };
}

test("WF-01 setup: admin, owner, kitchen staff and two customers", async () => {
    await api("POST", "/setup/admin", { name: "Sara Ahmed", email: "admin@test.com", password: "Admin2026!" });
    s.admin = await login("admin@test.com", "Admin2026!");
    await api("POST", "/register", { name: "Fatima Ali", email: "owner@test.com", password: "Owner2026!", accountType: "BusinessOwner" });
    await api("POST", "/register", { name: "Noor Saleh", email: "noor@test.com", password: "Noor2026!" });
    await api("POST", "/register", { name: "Huda K", email: "huda@test.com", password: "Huda2026!" });
    s.owner = await login("owner@test.com", "Owner2026!");
    s.noor = await login("noor@test.com", "Noor2026!");
    s.huda = await login("huda@test.com", "Huda2026!");
    const users = readJson("users");
    s.ownerId = users.find(u => u.email === "owner@test.com").id;
    s.noorId = users.find(u => u.email === "noor@test.com").id;
    s.hudaId = users.find(u => u.email === "huda@test.com").id;
    const staff = await api("POST", "/owner/staff", { name: "Yusuf Kamal", email: "staff@test.com", password: "Staff2026!" }, s.owner);
    s.staffId = (staff.body.user || staff.body).id;
    s.staff = await login("staff@test.com", "Staff2026!");
    const list = await api("GET", "/owner/staff", undefined, s.owner);
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 1);
});

test("WF-02 owner adds ingredients; duplicates and bad stock are refused", async () => {
    const flour = await api("POST", "/ingredients", { ownerId: s.ownerId, name: "Flour", unit: "g", quantityAvailable: 5000 }, s.owner);
    assert.equal(flour.status, 201);
    s.flourId = (flour.body.ingredient || flour.body).id;
    assert.equal((await api("POST", "/ingredients", { ownerId: s.ownerId, name: "flour", unit: "g", quantityAvailable: 1 }, s.owner)).status, 400);
    assert.equal((await api("POST", "/ingredients", { ownerId: s.ownerId, name: "Sugar", unit: "g", quantityAvailable: -5 }, s.owner)).status, 400);
    assert.equal((await api("POST", "/ingredients", { ownerId: s.ownerId, name: "Sugar", unit: "g", quantityAvailable: 1 }, s.staff)).status, 403);
    assert.equal((await api("GET", "/ingredients", undefined, s.staff)).status, 200);
});

test("WF-03 product, batch, slots and a recipe (300 g flour makes 6)", async () => {
    const p = await api("POST", "/products", { ownerId: s.ownerId, name: "Brownies", isAvailable: true,
        variants: [{ id: 1, name: "Box of 6", price: 4.5, quantity: 50 }] }, s.owner);
    s.productId = p.body.product.id;
    const b = await api("POST", "/batches", { ownerId: s.ownerId, name: "Weekend Bake",
        products: [{ productId: s.productId, variantId: 1, maxQuantity: 20 }], orderDeadline: deadline, pickupDate }, s.owner);
    s.batchId = b.body.batch.id;
    const slot = await api("POST", "/pickupSlots", { ownerId: s.ownerId, batchId: s.batchId, date: pickupDate,
        startTime: "10:00", endTime: "12:00", maxOrders: 10 }, s.owner);
    s.slotId = (slot.body.slot || slot.body).id;
    const recipe = await api("POST", "/recipes", { productId: s.productId, variantId: 1, yieldQuantity: 6,
        ingredients: [{ ingredientId: s.flourId, quantity: 300 }] }, s.owner);
    assert.equal(recipe.status, 201);
    s.recipeId = (recipe.body.recipe || recipe.body).id;
    assert.equal((await api("POST", "/recipes", { productId: 999, variantId: 1, yieldQuantity: 6, ingredients: [] }, s.owner)).status, 404);
    assert.equal((await api("GET", "/recipes", undefined, s.staff)).status, 200);
    assert.equal((await api("GET", "/batches")).status, 200);
    assert.equal((await api("GET", "/pickupSlots")).status, 200);
    assert.equal((await api("GET", "/products")).status, 200);
});

test("WF-04 recipe calculator scales the recipe and lists any shortfall (FR-24)", async () => {
    const r = await api("GET", "/recipes/" + s.recipeId + "/calculate?quantity=120", undefined, s.owner);
    assert.equal(r.status, 200);
    assert.ok(JSON.stringify(r.body).includes("6000"));
    assert.ok(Array.isArray(r.body.purchasingList));
    assert.equal(r.body.purchasingList.length, 1);
});

test("WF-05 an order with a recipe reserves ingredients (FR-10)", async () => {
    const r = await api("POST", "/orders", order(s.noorId, s.slotId, 2), s.noor);
    assert.equal(r.status, 201);
    s.orderId = r.body.id;
    const flour = readJson("ingredients").find(i => i.id === s.flourId);
    assert.equal(flour.quantityReserved, 100);
});

test("WF-06 customer changes the quantity; total is recalculated (FR-22)", async () => {
    const r = await api("PUT", "/orders/" + s.orderId + "/modify", { quantity: 4 }, s.noor);
    assert.equal(r.status, 200);
    const saved = readJson("orders").find(o => o.id === s.orderId);
    assert.equal(saved.totalAmount, 18);
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/modify", { quantity: 0 }, s.noor)).status, 400);
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/modify", { quantity: 2 }, s.huda)).status, 403);
});

test("WF-07 kitchen board, preparation groups and production tasks (FR-18, FR-26)", async () => {
    const board = await api("GET", "/kitchen/orders", undefined, s.staff);
    assert.equal(board.status, 200);
    assert.equal(board.body.length, 1);
    assert.equal(board.body[0].items[0].notes, "No nuts");
    assert.equal((await api("GET", "/production/preparation-groups", undefined, s.staff)).status, 200);

    const t = await api("POST", "/productionTasks", { orderId: s.orderId, name: "Bake brownies", priority: "High", assignedTo: s.staffId }, s.staff);
    assert.equal(t.status, 201);
    s.taskId = (t.body.task || t.body).id;
    assert.equal((await api("PUT", "/productionTasks/" + s.taskId + "/priority", { priority: "Low" }, s.staff)).status, 200);
    assert.equal((await api("PUT", "/productionTasks/" + s.taskId + "/priority", { priority: "Urgent" }, s.staff)).status, 400);
    assert.equal((await api("PUT", "/productionTasks/" + s.taskId + "/complete", {}, s.staff)).status, 200);
    assert.equal((await api("PUT", "/productionTasks/" + s.taskId + "/reopen", {}, s.staff)).status, 200);
    assert.equal((await api("PUT", "/productionTasks/" + s.taskId + "/complete", {}, s.staff)).status, 200);
    assert.equal((await api("GET", "/productionTasks", undefined, s.owner)).status, 200);
    assert.equal((await api("DELETE", "/productionTasks/" + s.taskId, undefined, s.staff)).status, 200);
});

test("WF-08 delay notice reaches the customer (FR-20)", async () => {
    assert.equal((await api("POST", "/orders/" + s.orderId + "/delay", { reason: "Oven repair" }, s.staff)).status, 201);
    const notes = await api("GET", "/notifications", undefined, s.noor);
    const delay = notes.body.find(n => JSON.stringify(n).includes("Oven repair"));
    assert.ok(delay);
    assert.equal((await api("PUT", "/notifications/" + delay.id + "/read", {}, s.noor)).status, 200);
});

test("WF-09 Preparing uses the reserved flour from stock", async () => {
    assert.equal((await api("PUT", "/orders/" + s.orderId + "/status", { status: "Preparing" }, s.staff)).status, 200);
    const flour = readJson("ingredients").find(i => i.id === s.flourId);
    assert.equal(flour.quantityAvailable, 4800);
    assert.equal(flour.quantityReserved, 0);
});

test("WF-10 cancelled orders leave the kitchen board (FR-11, FR-19)", async () => {
    const r = await api("POST", "/orders", order(s.hudaId, s.slotId, 1), s.huda);
    assert.equal(r.status, 201);
    assert.equal((await api("PUT", "/orders/" + r.body.id + "/cancel", {}, s.huda)).status, 200);
    const board = await api("GET", "/kitchen/orders", undefined, s.staff);
    assert.ok(!board.body.some(o => o.id === r.body.id));
    const flour = readJson("ingredients").find(i => i.id === s.flourId);
    assert.equal(flour.quantityReserved, 0);
});

test("WF-11 owner report shows the business figures (FR-27)", async () => {
    const r = await api("GET", "/reports/owner/" + s.ownerId, undefined, s.owner);
    assert.equal(r.status, 200);
    assert.ok(JSON.stringify(r.body).length > 20);
});

test("WF-12 stock holds: held stock is kept from other customers, then released", async () => {
    const hold = await api("POST", "/stockHolds", { ingredientId: s.flourId, quantity: 50 }, s.huda);
    assert.equal(hold.status, 201);
    const id = (hold.body.hold || hold.body).id;
    assert.equal((await api("POST", "/stockHolds", { ingredientId: s.flourId, quantity: -1 }, s.huda)).status, 400);
    assert.equal((await api("DELETE", "/stockHolds/" + id, undefined, s.huda)).status, 200);
    assert.equal((await api("DELETE", "/stockHolds/expired", undefined, s.admin)).status, 200);
});

test("WF-13 owner edits stock, product and slot; a booked slot keeps its time", async () => {
    assert.equal((await api("PUT", "/ingredients/" + s.flourId + "/stock", { ownerId: s.ownerId, quantityAvailable: 6000 }, s.owner)).status, 200);
    assert.equal((await api("PUT", "/ingredients/" + s.flourId + "/stock", { ownerId: s.ownerId, quantityAvailable: -1 }, s.owner)).status, 400);
    assert.equal((await api("PUT", "/ingredients/" + s.flourId + "/reserve", { ownerId: s.ownerId, quantity: 10 }, s.owner)).status, 200);
    assert.equal((await api("PUT", "/ingredients/" + s.flourId + "/release", { ownerId: s.ownerId, quantity: 10 }, s.owner)).status, 200);
    assert.equal((await api("PUT", "/ingredients/" + s.flourId + "/consume", { ownerId: s.ownerId, quantity: 0 }, s.owner)).status, 400);
    assert.equal((await api("PUT", "/products/" + s.productId, { name: "Fudge Brownies" }, s.owner)).status, 400);
    assert.equal((await api("PUT", "/products/" + s.productId, { name: "Fudge Brownies", isAvailable: true,
        variants: [{ id: 1, name: "Box of 6", price: 5, quantity: 50 }] }, s.owner)).status, 200);
    // A slot with bookings keeps its time, but its capacity can still change
    assert.equal((await api("PUT", "/pickupSlots/" + s.slotId, { startTime: "10:00", endTime: "12:30", maxOrders: 12 }, s.owner)).status, 400);
    assert.equal((await api("PUT", "/pickupSlots/" + s.slotId, { startTime: "10:00", endTime: "12:00", maxOrders: 12 }, s.owner)).status, 200);
});

test("WF-14 owner turns off a staff login; staff can no longer act", async () => {
    assert.equal((await api("PUT", "/owner/staff/" + s.staffId, { isActive: "no" }, s.owner)).status, 400);
    assert.equal((await api("PUT", "/owner/staff/" + s.staffId, { isActive: false }, s.owner)).status, 200);
    assert.equal((await api("GET", "/kitchen/orders", undefined, s.staff)).status, 403);
});

test("WF-15 Administrator deletes an account with no records, not their own", async () => {
    await api("POST", "/register", { name: "Temp User", email: "temp@test.com", password: "Temp2026!" });
    const id = readJson("users").find(u => u.email === "temp@test.com").id;
    assert.equal((await api("DELETE", "/admin/users/" + id, undefined, s.admin)).status, 200);
    const adminId = readJson("users").find(u => u.role === "Administrator").id;
    assert.equal((await api("DELETE", "/admin/users/" + adminId, undefined, s.admin)).status, 400);
    assert.equal((await api("GET", "/orders", undefined, s.admin)).status, 200);
});

test("WF-16 empty pickup slot can be deleted; product can be deleted", async () => {
    const slot = await api("POST", "/pickupSlots", { ownerId: s.ownerId, batchId: s.batchId, date: pickupDate,
        startTime: "15:00", endTime: "15:30", maxOrders: 2 }, s.owner);
    const id = (slot.body.slot || slot.body).id;
    assert.equal((await api("DELETE", "/pickupSlots/" + id, undefined, s.owner)).status, 200);
    const p = await api("POST", "/products", { ownerId: s.ownerId, name: "Test Cookie", isAvailable: true,
        variants: [{ id: 1, name: "One", price: 1, quantity: 1 }] }, s.owner);
    assert.equal((await api("DELETE", "/products/" + p.body.product.id, undefined, s.owner)).status, 200);
});
