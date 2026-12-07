/*
 * BatchBite - Pickup Slots page (Business Owner)
 * Module: Pickup and Order Management (Marwa)
 * Requirements: FR-12 (owner sets pickup slots with a maximum number of orders),
 *               FR-13 (full slots cannot be chosen), FR-21 (no duplicate submissions)
 *
 * Backend routes used:
 *   GET  /batches            - the owner's batches (pickup date comes from the batch)
 *   GET  /pickupSlots        - all slots; filtered to this owner
 *   POST /pickupSlots        - create a slot { ownerId, batchId, date, startTime, endTime, maxOrders }
 *   PUT  /pickupSlots/:id    - edit a slot { startTime, endTime, maxOrders } (Phase 3)
 *   DELETE /pickupSlots/:id  - delete a slot with no bookings (Phase 3)
 *   GET  /owners/:id/orders  - orders booked into each slot
 *
 * Phase 3 improvement: slots can now be edited and deleted.
 *   - A slot with no bookings can have its time, its maximum, or both changed, or be deleted.
 *   - A booked slot keeps its time (customers were told it), but its maximum can
 *     change as long as it is not lower than the orders already booked.
 */
(async () => {
  const me = await Auth.requireRole(['BusinessOwner']);
  if (!me) return;
  UI.renderHeader(me, 'slots');

  const E = UI.escape;
  const api = (path, options) => Api.request(path, Object.assign({ token: Auth.token() }, options || {}));

  const form = document.getElementById('slot-form');
  const batchSelect = document.getElementById('batchId');
  const dateInput = document.getElementById('date');
  const addBtn = document.getElementById('add-btn');
  const listEl = document.getElementById('slot-list');
  const statsEl = document.getElementById('stats');
  const filterBatch = document.getElementById('filter-batch');

  let batches = [];
  let slots = [];
  let orders = [];
  let availability = 'all';

  /* ---------- helpers ---------- */

  // "13:30" -> 810, so times can be compared as numbers
  const toMinutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  // "13:30" -> "1:30 PM" for display
  const timeLabel = t => {
    const [h, m] = String(t).split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + ' ' + suffix;
  };
  const batchById = id => batches.find(b => b.id === id);
  // A slot is full once its booked orders reach its maximum (FR-13)
  const isFull = s => (s.reservedOrders || 0) >= s.maxOrders;
  // Orders in a slot that still need collecting (cancelled ones don't count)
  const activeOrdersIn = slotId => orders.filter(o => o.pickupSlotId === slotId && o.status !== 'Cancelled');

  /* ---------- load ---------- */

  // Fetch this owner's batches, slots and orders, then redraw the whole page
  async function load() {
    listEl.innerHTML = '<p class="loading">Loading...</p>';
    try {
      const [allBatches, allSlots, ownerOrders] = await Promise.all([
        api('/batches'),
        api('/pickupSlots'),
        api('/owners/' + me.id + '/orders')
      ]);
      batches = allBatches.filter(b => b.ownerId === me.id)
        .sort((a, b) => String(a.pickupDate).localeCompare(String(b.pickupDate)));
      slots = allSlots.filter(s => s.ownerId === me.id);
      orders = ownerOrders;
      renderForm();
      renderStats();
      renderList();
    } catch (err) {
      listEl.innerHTML = '<p class="form-error">' + E(err.message) + '</p>';
    }
  }

  /* ---------- form ---------- */

  // Fill the batch list in the form; if there are no batches, explain what to do first
  function renderForm() {
    const previous = batchSelect.value;
    if (!batches.length) {
      batchSelect.innerHTML = '<option value="">No batches yet</option>';
      batchSelect.disabled = true;
      addBtn.disabled = true;
      dateInput.value = '';
      form.querySelector('.form-error').textContent = 'Create a batch in Products & Batches first, then add its pickup slots here.';
      form.querySelector('.form-error').hidden = false;
    } else {
      batchSelect.disabled = false;
      addBtn.disabled = false;
      batchSelect.innerHTML = batches.map(b =>
        '<option value="' + b.id + '">' + E(b.name) + ' (pickup ' + E(UI.formatDate(b.pickupDate)) + ')' +
        (b.status !== 'Open' ? ' - closed' : '') + '</option>').join('');
      if (previous && batchById(Number(previous))) batchSelect.value = previous;
      syncDate();
    }

    filterBatch.innerHTML = '<option value="all">All batches</option>' +
      batches.map(b => '<option value="' + b.id + '">' + E(b.name) + '</option>').join('');
  }

  // The pickup date always comes from the chosen batch, so it is copied in here
  function syncDate() {
    const b = batchById(Number(batchSelect.value));
    dateInput.value = b ? String(b.pickupDate).slice(0, 10) : '';
  }
  batchSelect.addEventListener('change', syncDate);

  // Input rules for the add form. Returns { ok: true } or the error and the field to show it under.
  // excludeId is used when editing, so a slot is not compared with itself.
  function validate(data, excludeId) {
    if (!data.batchId) return { ok: false, error: 'Choose a batch.', field: 'batchId' };
    if (!/^\d{2}:\d{2}$/.test(data.startTime)) return { ok: false, error: 'Enter a start time.', field: 'startTime' };
    if (!/^\d{2}:\d{2}$/.test(data.endTime)) return { ok: false, error: 'Enter an end time.', field: 'endTime' };
    if (toMinutes(data.endTime) <= toMinutes(data.startTime)) return { ok: false, error: 'The end time must be after the start time.', field: 'endTime' };
    if (!Number.isInteger(data.maxOrders) || data.maxOrders < 1) return { ok: false, error: 'Enter 1 or more.', field: 'maxOrders' };
    if (data.maxOrders > 500) return { ok: false, error: 'Enter 500 or fewer.', field: 'maxOrders' };

    const sameBatch = slots.filter(s => s.batchId === data.batchId && s.id !== excludeId);
    if (sameBatch.some(s => s.startTime === data.startTime && s.endTime === data.endTime)) {
      return { ok: false, error: 'This batch already has a slot at this time.', field: 'startTime' };
    }
    const overlap = sameBatch.find(s =>
      toMinutes(data.startTime) < toMinutes(s.endTime) && toMinutes(s.startTime) < toMinutes(data.endTime));
    if (overlap) {
      return { ok: false, error: 'This overlaps the ' + timeLabel(overlap.startTime) + ' to ' + timeLabel(overlap.endTime) + ' slot.', field: 'startTime' };
    }
    return { ok: true };
  }

  // Add slot: check the input, send it once, then suggest the next time straight after it
  form.addEventListener('submit', async event => {
    event.preventDefault();
    UI.clearErrors(form);
    const raw = UI.formData(form);
    const batch = batchById(Number(raw.batchId));
    const data = {
      ownerId: me.id,
      batchId: batch ? batch.id : null,
      date: batch ? String(batch.pickupDate).slice(0, 10) : '',
      startTime: raw.startTime,
      endTime: raw.endTime,
      maxOrders: Number(raw.maxOrders)
    };

    const check = validate(data);
    if (!check.ok) return UI.showResultError(form, check);

    UI.setBusy(addBtn, true, 'Adding...');            // FR-21: one request per click
    try {
      await api('/pickupSlots', { method: 'POST', body: data });
      UI.toast('Pickup slot ' + timeLabel(data.startTime) + ' to ' + timeLabel(data.endTime) + ' added.');
      // Suggest the next slot straight after this one
      const length = toMinutes(data.endTime) - toMinutes(data.startTime);
      const next = toMinutes(data.endTime);
      const fmt = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
      if (next + length < 24 * 60) {
        form.startTime.value = fmt(next);
        form.endTime.value = fmt(next + length);
      }
      await load();
    } catch (err) {
      UI.showResultError(form, { ok: false, error: err.message });
    } finally {
      UI.setBusy(addBtn, false);
    }
  });

  /* ---------- summary ---------- */

  // The four boxes at the top: slots, orders booked, spaces left, full slots
  function renderStats() {
    const capacity = slots.reduce((sum, s) => sum + s.maxOrders, 0);
    const booked = slots.reduce((sum, s) => sum + (s.reservedOrders || 0), 0);
    const full = slots.filter(isFull).length;
    statsEl.innerHTML = [
      ['Pickup slots', slots.length],
      ['Orders booked', booked],
      ['Spaces left', Math.max(0, capacity - booked)],
      ['Full slots', full]
    ].map(([label, value]) => '<div class="stat"><div class="value">' + value + '</div><div class="label">' + label + '</div></div>').join('');
  }

  /* ---------- list ---------- */

  // Draw the slots grouped by batch, after applying the batch and availability filters
  function renderList() {
    const batchFilter = filterBatch.value || 'all';
    let shown = slots.slice();
    if (batchFilter !== 'all') shown = shown.filter(s => s.batchId === Number(batchFilter));
    if (availability === 'open') shown = shown.filter(s => !isFull(s));
    if (availability === 'full') shown = shown.filter(isFull);

    if (!slots.length) {
      listEl.innerHTML = '<div class="card empty">No pickup slots yet. Add your first one with the form.</div>';
      return;
    }
    if (!shown.length) {
      listEl.innerHTML = '<div class="card empty">No slots match these filters.</div>';
      return;
    }

    const groups = batches.filter(b => shown.some(s => s.batchId === b.id));
    listEl.innerHTML = groups.map(b => {
      const own = shown.filter(s => s.batchId === b.id).sort((x, y) => toMinutes(x.startTime) - toMinutes(y.startTime));
      return '<div class="card batch-group">' +
        '<h3>' + E(b.name) + '</h3>' +
        '<p class="muted small">Pickup on ' + E(UI.formatDate(b.pickupDate)) + ' &middot; batch ' + E(b.status) + '</p>' +
        '<div class="slot-list">' + own.map(slotHtml).join('') + '</div>' +
      '</div>';
    }).join('');

    listEl.querySelectorAll('[data-orders]').forEach(btn =>
      btn.addEventListener('click', () => showOrders(Number(btn.dataset.orders))));
    listEl.querySelectorAll('[data-edit]').forEach(btn =>
      btn.addEventListener('click', () => editSlot(Number(btn.dataset.edit))));
    listEl.querySelectorAll('[data-delete]').forEach(btn =>
      btn.addEventListener('click', () => deleteSlot(Number(btn.dataset.delete), btn)));
  }

  // One slot card: time, how full it is, and the View orders / Edit / Delete buttons
  function slotHtml(s) {
    const booked = s.reservedOrders || 0;
    const pct = Math.min(100, Math.round(booked / s.maxOrders * 100));
    const meterClass = pct >= 100 ? 'full' : pct >= 75 ? 'warn' : '';
    const count = activeOrdersIn(s.id).length;
    return '<div class="slot">' +
      '<div class="time">' + E(timeLabel(s.startTime)) + ' to ' + E(timeLabel(s.endTime)) + '</div>' +
      '<div class="meter ' + meterClass + '" role="img" aria-label="' + booked + ' of ' + s.maxOrders + ' booked"><span style="width:' + pct + '%"></span></div>' +
      '<div class="small">' + booked + ' / ' + s.maxOrders + ' booked ' +
        (isFull(s) ? '<span class="order-status st-Cancelled">Full</span>' : '<span class="muted">(' + (s.maxOrders - booked) + ' left)</span>') +
      '</div>' +
      '<div class="slot-actions">' +
        (count ? '<button type="button" class="link-btn small" data-orders="' + s.id + '">View ' + count + ' order' + (count > 1 ? 's' : '') + '</button>' : '') +
        '<button type="button" class="link-btn small" data-edit="' + s.id + '">Edit</button>' +
        (booked === 0 ? '<button type="button" class="link-btn small danger" data-delete="' + s.id + '">Delete</button>' : '') +
      '</div>' +
    '</div>';
  }

  // Pop-up listing the orders booked into one slot
  function showOrders(slotId) {
    const s = slots.find(x => x.id === slotId);
    const list = activeOrdersIn(slotId);
    UI.modal({
      title: 'Orders for ' + timeLabel(s.startTime) + ' to ' + timeLabel(s.endTime),
      bodyHtml: '<div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th></tr></thead><tbody>' +
        list.map(o => '<tr><td>#' + o.id + '</td><td>' + E(o.customerName) + '</td><td><span class="order-status st-' + E(o.status) + '">' + E(o.status) + '</span></td></tr>').join('') +
        '</tbody></table></div>',
      confirmText: 'Close',
      cancelText: 'Back'
    });
  }

  /* ---------- edit and delete (Phase 3 improvement) ---------- */

  // Edit a slot in a pop-up. If it already has bookings, only the maximum can change.
  async function editSlot(slotId) {
    const s = slots.find(x => x.id === slotId);
    const booked = s.reservedOrders || 0;
    const locked = booked > 0 ? ' disabled' : '';
    const result = await UI.modal({
      title: 'Edit the ' + timeLabel(s.startTime) + ' to ' + timeLabel(s.endTime) + ' slot',
      message: booked > 0
        ? 'This slot has ' + booked + ' booking' + (booked > 1 ? 's' : '') + ', so its time stays the same. You can change the maximum (' + booked + ' or more).'
        : 'No one has booked this slot yet, so you can change its time and maximum.',
      bodyHtml:
        '<div class="form-grid">' +
          '<div class="field"><label for="e-start">Start time</label>' +
            '<input type="time" id="e-start" name="startTime" value="' + E(s.startTime) + '"' + locked + '>' +
            '<div class="field-error" data-error-for="startTime"></div></div>' +
          '<div class="field"><label for="e-end">End time</label>' +
            '<input type="time" id="e-end" name="endTime" value="' + E(s.endTime) + '"' + locked + '>' +
            '<div class="field-error" data-error-for="endTime"></div></div>' +
        '</div>' +
        '<div class="field"><label for="e-max">Maximum orders in this slot</label>' +
          '<input type="number" id="e-max" name="maxOrders" min="' + Math.max(1, booked) + '" max="500" value="' + s.maxOrders + '">' +
          '<div class="field-error" data-error-for="maxOrders"></div></div>',
      confirmText: 'Save changes',
      onSubmit: async f => {
        const data = {
          batchId: s.batchId,
          startTime: booked > 0 ? s.startTime : f.startTime.value,
          endTime: booked > 0 ? s.endTime : f.endTime.value,
          maxOrders: Number(f.maxOrders.value)
        };
        const check = validate(data, s.id);
        if (!check.ok) return check;
        if (data.maxOrders < booked) {
          return { ok: false, error: 'This slot has ' + booked + ' booking' + (booked > 1 ? 's' : '') + ', so enter ' + booked + ' or more.', field: 'maxOrders' };
        }
        if (data.startTime === s.startTime && data.endTime === s.endTime && data.maxOrders === s.maxOrders) {
          return { ok: false, error: 'Nothing has changed.' };
        }
        const submit = f.querySelector('[type=submit]');
        UI.setBusy(submit, true, 'Saving...');           // FR-21: one request per click
        try {
          await api('/pickupSlots/' + s.id, { method: 'PUT', body: { startTime: data.startTime, endTime: data.endTime, maxOrders: data.maxOrders } });
          return { ok: true, value: data };
        } catch (err) {
          UI.setBusy(submit, false);
          return { ok: false, error: err.message };
        }
      }
    });
    if (result) {
      const saved = result.value;
      UI.toast('Pickup slot updated: ' + timeLabel(saved.startTime) + ' to ' + timeLabel(saved.endTime) + ', up to ' + saved.maxOrders + ' orders.');
      await load();
    }
  }

  // Delete a slot after the owner confirms. Only shown for slots with no bookings.
  async function deleteSlot(slotId, button) {
    const s = slots.find(x => x.id === slotId);
    const yes = await UI.confirm({
      title: 'Delete the ' + timeLabel(s.startTime) + ' to ' + timeLabel(s.endTime) + ' slot?',
      message: 'Customers will no longer be able to choose this time. This cannot be undone.',
      confirmText: 'Delete slot',
      cancelText: 'Keep slot',
      danger: true
    });
    if (!yes) return;
    UI.setBusy(button, true, 'Deleting...');              // FR-21
    try {
      await api('/pickupSlots/' + s.id, { method: 'DELETE' });
      UI.toast('Pickup slot ' + timeLabel(s.startTime) + ' to ' + timeLabel(s.endTime) + ' deleted.');
      await load();
    } catch (err) {
      UI.toast(err.message, 'error');
      UI.setBusy(button, false);
    }
  }

  /* ---------- filters ---------- */

  filterBatch.addEventListener('change', renderList);
  document.querySelectorAll('[data-filter]').forEach(chip => chip.addEventListener('click', () => {
    availability = chip.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
    renderList();
  }));
  document.getElementById('refresh-btn').addEventListener('click', load);

  load();
})();
