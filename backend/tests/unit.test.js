// Unit tests: each helper function is called directly, with no server running.
const test = require("node:test");
const assert = require("node:assert/strict");
const { server } = require("./helpers");

const { hashPassword, checkPassword, slotMinutes, slotTimeProblem, safeUser } = server;

test("UT-01 hashPassword stores salt and hash, never the plain password", () => {
    const stored = hashPassword("Admin2026!");
    const [salt, hash] = stored.split(":");
    assert.equal(salt.length, 32);
    assert.equal(hash.length, 128);
    assert.ok(!stored.includes("Admin2026!"));
});

test("UT-02 hashPassword gives a different result each time (random salt)", () => {
    assert.notEqual(hashPassword("same-password"), hashPassword("same-password"));
});

test("UT-03 checkPassword accepts the right password", () => {
    assert.equal(checkPassword("Admin2026!", hashPassword("Admin2026!")), true);
});

test("UT-04 checkPassword rejects a wrong password", () => {
    assert.equal(checkPassword("Admin2027!", hashPassword("Admin2026!")), false);
});

test("UT-05 checkPassword rejects broken or missing stored values", () => {
    assert.equal(checkPassword("x", undefined), false);
    assert.equal(checkPassword("x", "no-colon-here"), false);
    assert.equal(checkPassword("x", "salt:abcd"), false);
});

test("UT-06 slotMinutes turns a clock time into minutes after midnight", () => {
    assert.equal(slotMinutes("00:00"), 0);
    assert.equal(slotMinutes("13:30"), 810);
    assert.equal(slotMinutes("23:59"), 1439);
});

const slots = [
    { id: 1, batchId: 1, date: "2026-12-18", startTime: "12:00", endTime: "12:30" },
    { id: 2, batchId: 2, date: "2026-12-18", startTime: "12:00", endTime: "12:30" }
];

test("UT-07 slotTimeProblem allows a slot right after another one", () => {
    assert.equal(slotTimeProblem(slots, 1, "2026-12-18", "12:30", "13:00", null), null);
});

test("UT-08 slotTimeProblem refuses an exact duplicate slot", () => {
    assert.equal(slotTimeProblem(slots, 1, "2026-12-18", "12:00", "12:30", null),
        "This pickup slot already exists");
});

test("UT-09 slotTimeProblem refuses an overlapping slot and names it", () => {
    assert.equal(slotTimeProblem(slots, 1, "2026-12-18", "12:15", "12:45", null),
        "This overlaps the 12:00 to 12:30 slot");
});

test("UT-10 slotTimeProblem ignores other batches and the slot being edited", () => {
    assert.equal(slotTimeProblem(slots, 3, "2026-12-18", "12:00", "12:30", null), null);
    assert.equal(slotTimeProblem(slots, 1, "2026-12-18", "12:00", "12:30", 1), null);
});

test("UT-11 safeUser never returns the password hash", () => {
    const out = safeUser({ id: 7, name: "Noor", email: "n@x.com", role: "Customer",
        isActive: true, passwordHash: "secret" });
    assert.deepEqual(Object.keys(out).sort(), ["email", "id", "isActive", "name", "role"]);
});
