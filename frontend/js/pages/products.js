/*
 * BatchBite - Products & Batches page (Business Owner) - Shaikha
 * ------------------------------------------------------------------
 * FR-4  Add, edit, hide/show and delete products with variants, prices, stock and a photo
 * FR-5  Create production batches with an order deadline, pickup date and maximum quantity
 * FR-6  A batch shows as Closed once its deadline passes or it is full (the backend closes it)
 *
 * Backend routes used:
 *   GET  /products, /batches, /recipes      - load the owner's data
 *   POST /products,  PUT /products/:id      - add or edit a product (also used to hide/show)
 *   DELETE /products/:id                     - delete a product
 *   POST /batches                            - create a batch
 *
 * Variants are typed one per line as "name, price, quantity", e.g. "Box of 6, 4.5, 20".
 * The page checks the input first; the backend checks it again and is the final authority.
 */
(async () => {
  // Only Business Owners can open this page; anyone else is sent to login / Access Denied.
  const me = await Auth.requireRole(['BusinessOwner']);
  if (!me) return;
  UI.renderHeader(me, 'products');
  // Short helpers: E escapes text before it goes into HTML; api() sends requests with the login token.
  const E = UI.escape, api = (p, o) => Api.request(p, Object.assign({ token: Auth.token() }, o || {}));
  // The backend may return a plain array or { products: [...] } / { batches: [...] }, so accept both.
  const list = r => Array.isArray(r) ? r : (r.products || r.batches || []);
  const root = document.getElementById('root');
  // prods = this owner's products, bats = this owner's batches, recipes = recipes for the recipe badges.
  let prods = [], bats = [], recipes = [];

  // Load products, batches and recipes together, keep only this owner's items, then redraw the page.
  async function load() {
    try {
      const [p, b, r] = await Promise.all([api('/products'), api('/batches'), api('/recipes').catch(() => [])]);
      recipes = Array.isArray(r) ? r : [];
      prods = list(p).filter(x => x.ownerId == me.id);
      bats = list(b).filter(x => x.ownerId == me.id);
      draw();
    } catch (err) { root.innerHTML = '<p class="form-error">' + E(err.message) + '</p>'; }
  }
  // Readable label for a batch line, e.g. "Cupcakes (Box of 6)".
  const vname = (pid, vid) => { const p = prods.find(x => x.id == pid), v = p && (p.variants || []).find(x => x.id == vid); return p ? p.name + (v ? ' (' + v.name + ')' : '') : 'Product #' + pid; };
  // A batch is open only while its status is Open AND the order deadline has not passed.
  const isOpen = b => b.status === 'Open' && new Date(b.orderDeadline) > new Date();

  // Draws the product cards and the batch cards, then connects every button to its action.
  function draw() {
    root.innerHTML = '<h2>My products</h2>' + (prods.length ? '<div class="shop-grid">' + prods.map(p =>
      '<div class="card">' + ProductPhoto.img(p.image, p.name, 'product-photo') + '<h3>' + E(p.name) + ' <span class="pill ' + (p.isAvailable === false ? 'off' : '') + '">' + (p.isAvailable === false ? 'Hidden' : 'Available') + '</span></h3>' +
      '<p class="muted small">' + E(p.description || 'No description yet.') + '</p>' +
      (p.variants || []).map(v => '<div class="line"><span>' + E(v.name) + '<br><span class="small ' + (RecipeEditor.activeRecipe(recipes, p.id, v.id) ? 'muted' : 'recipe-missing') + '">' + (RecipeEditor.activeRecipe(recipes, p.id, v.id) ? 'Recipe added' : 'No recipe yet') + '</span></span><span>BD ' + Number(v.price).toFixed(2) + ' &middot; ' + E(v.quantity) + ' in stock</span></div>').join('') +
      '<div class="row-gap" style="margin-top:.8rem"><button class="btn btn-secondary btn-sm" data-edit="' + p.id + '">Edit</button><button class="btn btn-secondary btn-sm" data-recipe="' + p.id + '">Recipe</button><button class="btn btn-secondary btn-sm" data-toggle="' + p.id + '">' + (p.isAvailable === false ? 'Show in catalogue' : 'Hide') + '</button><button class="btn btn-danger-ghost btn-sm" data-del="' + p.id + '">Delete</button></div></div>').join('') + '</div>'
      : '<div class="card empty">No products yet. Add your first product to get started.</div>') +
      '<div class="page-head" style="margin-top:2rem"><h2>My batches</h2><button class="btn btn-primary" id="new-batch">Create batch</button></div>' +
      // Each batch card shows its deadline, pickup date and "ordered / maximum" for every product.
      (bats.length ? '<div class="shop-grid">' + bats.map(b =>
        '<div class="card"><h3>' + E(b.name) + ' <span class="pill ' + (isOpen(b) ? '' : 'off') + '">' + (isOpen(b) ? 'Open' : 'Closed') + '</span></h3>' +
        '<p class="muted small">Order by ' + UI.formatDate(b.orderDeadline, true) + '<br>Pickup on ' + UI.formatDate(b.pickupDate) + '</p>' +
        (b.products || []).map(i => '<div class="line"><span>' + E(vname(i.productId, i.variantId)) + '</span><span>' + (i.orderedQuantity || 0) + ' / ' + i.maxQuantity + ' ordered</span></div>').join('') + '</div>').join('') + '</div>'
        : '<div class="card empty">No batches yet. Create a batch so customers can order.</div>');
    // Connect the buttons on each card (Edit, Recipe, Hide/Show, Delete) and the Create batch button.
    root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => productForm(prods.find(p => p.id == b.dataset.edit)));
    root.querySelectorAll('[data-recipe]').forEach(b => b.onclick = async () => { if (await RecipeEditor.open(prods.find(p => p.id == b.dataset.recipe), me)) { UI.toast('Recipe saved.'); load(); } });
    root.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => toggle(prods.find(p => p.id == b.dataset.toggle)));
    root.querySelectorAll('[data-del]').forEach(b => b.onclick = () => del(prods.find(p => p.id == b.dataset.del)));
    document.getElementById('new-batch').onclick = batchForm;
  }

  // Turns the variants text box into objects: each line "name, price, quantity" becomes one variant.
  const parseVariants = (text, old) => text.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [name, price, qty] = l.split(',').map(s => s.trim());
    return { id: i + 1, name, price: Number(price), quantity: Number(qty) };
  });
  // Add product (p = null) or Edit product (p = the product). Opens a form in a pop-up window.
  async function productForm(p) {
    const v = p ? (p.variants || []).map(x => [x.name, x.price, x.quantity].join(', ')).join('\n') : '';
    const pending = UI.modal({
      title: p ? 'Edit product' : 'Add product', confirmText: 'Save product',
      bodyHtml: '<div class="field"><label>Name</label><input type="text" name="name" value="' + E(p ? p.name : '') + '"><div class="field-error" data-error-for="name"></div></div>' +
        '<div class="field"><label>Description and ingredients</label><textarea name="description" rows="3">' + E(p ? p.description : '') + '</textarea></div>' +
        ProductPhoto.fieldHtml(p ? p.image : '') +
        '<div class="field"><label>Variants, one per line: name, price, quantity</label><textarea name="variants" rows="3" placeholder="Box of 6, 4.5, 20">' + E(v) + '</textarea><div class="field-error" data-error-for="variants"></div></div>',
      // Runs when the owner clicks Save product. Returning { ok: false } shows the error under the field.
      onSubmit: async form => {
        const f = UI.formData(form), vars = parseVariants(f.variants || '');
        // Input rules: a name is required; every variant needs a name, a price above 0 and a stock of 0 or more.
        if (!f.name.trim()) return { ok: false, field: 'name', error: 'Enter a product name.' };
        if (!vars.length || vars.some(x => !x.name || !(x.price > 0) || !(x.quantity >= 0) || isNaN(x.quantity))) return { ok: false, field: 'variants', error: 'Use "name, price, quantity" on each line, with a price above 0.' };
        const body = { name: f.name.trim(), description: f.description.trim(), image: f.image.trim(), variants: vars, isAvailable: p ? p.isAvailable !== false : true };
        try {
          if (p) await api('/products/' + p.id, { method: 'PUT', body });
          // A new product is created first (POST), then saved again with PUT so all its fields (photo, variants) are stored.
          else { const r = await api('/products', { method: 'POST', body: Object.assign({ ownerId: me.id }, body) }); const np = r.product || r; if (np && np.id) await api('/products/' + np.id, { method: 'PUT', body }); }
          return { ok: true };
        } catch (err) { return { ok: false, error: err.message }; }
      }
    });
    ProductPhoto.wire(document.querySelector('.modal form'));   // photo upload, preview and remove
    await pending.then(ok => { if (ok) { UI.toast('Product saved.'); load(); } });
  }
  // Hide / Show: flips isAvailable. Hidden products disappear from the customer catalogue.
  async function toggle(p) {
    try { await api('/products/' + p.id, { method: 'PUT', body: { name: p.name, description: p.description, image: p.image, variants: p.variants, isAvailable: p.isAvailable === false } }); load(); }
    catch (err) { UI.toast(err.message, 'error'); }
  }
  // Delete a product after the owner confirms.
  async function del(p) {
    if (!await UI.confirm({ title: 'Delete ' + p.name + '?', message: 'Customers will no longer see it.', confirmText: 'Delete', danger: true })) return;
    try { await api('/products/' + p.id, { method: 'DELETE' }); UI.toast('Product deleted.'); load(); } catch (err) { UI.toast(err.message, 'error'); }
  }
  // Create batch: the owner names it, sets the deadline, pickup date and a maximum quantity per product.
  async function batchForm() {
    // Only products that are not hidden can be added to a batch.
    const vs = prods.filter(p => p.isAvailable !== false).flatMap(p => (p.variants || []).map(v => ({ pid: p.id, vid: v.id, label: p.name + ' (' + v.name + ')' })));
    if (!vs.length) return UI.toast('Add an available product first.', 'error');
    await UI.modal({
      title: 'Create batch', confirmText: 'Create batch',
      bodyHtml: '<div class="field"><label>Batch name</label><input type="text" name="name"><div class="field-error" data-error-for="name"></div></div>' +
        '<div class="field"><label>Order deadline</label><input type="datetime-local" name="deadline"><div class="field-error" data-error-for="deadline"></div></div>' +
        '<div class="field"><label>Pickup date</label><input type="date" name="pickup"><div class="field-error" data-error-for="pickup"></div></div>' +
        '<div class="field"><label>Maximum quantity (leave empty to leave a product out)</label>' + vs.map((v, i) => '<div class="line"><span>' + E(v.label) + '</span><input type="number" min="1" name="max' + i + '"></div>').join('') + '</div>',
      onSubmit: async form => {
        // Keep only the products the owner gave a maximum quantity to.
        const f = UI.formData(form), items = vs.map((v, i) => ({ productId: v.pid, variantId: v.vid, maxQuantity: parseInt(f['max' + i]) })).filter(i => i.maxQuantity > 0);
        // Input rules for a batch (the backend checks these again).
        if (!f.name.trim()) return { ok: false, field: 'name', error: 'Enter a batch name.' };
        if (!f.deadline) return { ok: false, field: 'deadline', error: 'Choose an order deadline.' };
        if (!f.pickup) return { ok: false, field: 'pickup', error: 'Choose a pickup date.' };
        if (new Date(f.deadline) <= new Date()) return { ok: false, field: 'deadline', error: 'The deadline must be in the future.' };
        // Phase 3 improvement: the pickup date must come after the order deadline (same rule as the backend).
        if (Date.parse(f.pickup) <= new Date(f.deadline).getTime()) return { ok: false, field: 'pickup', error: 'The pickup date must be after the order deadline.' };
        if (!items.length) return { ok: false, error: 'Set a maximum quantity for at least one product.' };
        try { await api('/batches', { method: 'POST', body: { ownerId: me.id, name: f.name.trim(), orderDeadline: new Date(f.deadline).toISOString(), pickupDate: f.pickup, products: items } }); return { ok: true }; }
        catch (err) { return { ok: false, error: err.message }; }
      }
    }).then(ok => { if (ok) { UI.toast('Batch created.'); load(); } });
  }
  // Start: connect the Add product button and load the data.
  document.getElementById('new-product').onclick = () => productForm(null);
  load();
})();
