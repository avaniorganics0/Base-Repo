// Avani Life Organics — Frontend Logic with 2 Roles (Customer & Admin)

const state = {
  products: [],
  hasLoadedOnce: false,
  category: '',
  search: '',
  sort: '',
  cart: [],
  token: localStorage.getItem('avani_token') || null,
  user: JSON.parse(localStorage.getItem('avani_user') || 'null'),
  redirectAdminAfterLogin: false,
  highlightProductId: null,
};

const categoryLabels = {
  oils: 'Oils',
  spices: 'Spices',
  sweeteners: 'Sweeteners',
  skincare: 'Skincare',
  beverages: 'Beverages',
  grains: 'Grains & Pulses',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCategoryLabel(category) {
  return categoryLabels[category] || category || 'Organic';
}

// Check if currently logged in user is admin
function isAdminUser() {
  return state.user && state.user.role === 'admin';
}

// --- Toast System ---
function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toast-message');
  msgEl.textContent = message;

  if (isError) {
    toast.className = toast.className.replace('bg-forest-800', 'bg-rose-700');
  } else {
    toast.className = toast.className.replace('bg-rose-700', 'bg-forest-800');
  }

  toast.classList.remove('translate-y-24', 'opacity-0');
  setTimeout(() => {
    toast.classList.add('translate-y-24', 'opacity-0');
  }, 3200);
}

// --- Auth Headers Helper ---
function getAuthHeaders(isJson = true) {
  const headers = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }
  return headers;
}

// --- Fetch Products from API ---
async function fetchProducts() {
  const skeleton = document.getElementById('productsSkeleton');
  const grid = document.getElementById('productsGrid');
  const emptyState = document.getElementById('emptyState');
  const errorState = document.getElementById('errorState');
  const loadingBadge = document.getElementById('catalogLoadingBadge');

  errorState.classList.add('hidden');

  if (!state.hasLoadedOnce) {
    skeleton.classList.remove('hidden');
    grid.classList.add('hidden');
    emptyState.classList.add('hidden');
  } else {
    loadingBadge.classList.remove('hidden');
    loadingBadge.classList.add('inline-flex');
    grid.classList.add('opacity-50');
  }

  try {
    const params = new URLSearchParams();
    if (state.category) params.append('category', state.category);
    if (state.search) params.append('search', state.search);
    if (state.sort) params.append('sort', state.sort);

    const res = await fetch(`/api/products?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load products');

    state.products = data.products || [];
    state.hasLoadedOnce = true;
    renderProducts();
    updateFilterSummary();
  } catch (err) {
    console.error('Failed to load products:', err);
    grid.classList.add('hidden');
    emptyState.classList.add('hidden');
    errorState.classList.remove('hidden');
    const countEl = document.getElementById('catalogCount');
    if (countEl) countEl.classList.add('hidden');
  } finally {
    skeleton.classList.add('hidden');
    loadingBadge.classList.add('hidden');
    loadingBadge.classList.remove('inline-flex');
    grid.classList.remove('opacity-50');
  }
}

// --- Product Structured Data (ItemList) ---
function updateProductSchema() {
  let script = document.getElementById('product-list-jsonld');
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'product-list-jsonld';
    document.head.appendChild(script);
  }

  if (!state.products.length) {
    script.textContent = '';
    return;
  }

  const origin = window.location.origin;
  const items = state.products.map((product, index) => {
    const url = `${origin}/?product=${encodeURIComponent(product.id)}`;
    let image;
    if (product.image) {
      try {
        image = new URL(product.image, origin).href;
      } catch (_) {
        image = undefined;
      }
    }

    return {
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Product',
        '@id': `${url}#product`,
        name: product.name,
        description: product.description || '',
        url,
        ...(image ? { image } : {}),
        category: formatCategoryLabel(product.category),
        sku: `ALO-${product.id}`,
        brand: { '@type': 'Brand', name: 'Avani Life Organics' },
        offers: {
          '@type': 'Offer',
          url,
          priceCurrency: 'INR',
          price: Number(product.price).toFixed(2),
          availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: 'Avani Life Organics' },
        },
      },
    };
  });

  script.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Avani Life Organics — Organic Products',
    numberOfItems: items.length,
    itemListElement: items,
  });
}

// --- Highlight a product opened from a shared/indexed product link ---
function highlightRequestedProduct() {
  if (!state.highlightProductId) return;
  const card = document.getElementById(`product-${state.highlightProductId}`);
  if (!card) return;

  card.style.boxShadow = '0 0 0 3px #2d6a4f, 0 24px 48px -24px rgba(27, 67, 50, 0.45)';
  card.style.borderColor = '#2d6a4f';
  card.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'center',
  });
  state.highlightProductId = null;
}

// --- Render Products Grid ---
function renderProducts() {
  const grid = document.getElementById('productsGrid');
  const emptyState = document.getElementById('emptyState');
  const countEl = document.getElementById('catalogCount');
  const isAdmin = isAdminUser();

  if (countEl) {
    countEl.textContent = `${state.products.length} product${state.products.length === 1 ? '' : 's'}`;
    countEl.classList.remove('hidden');
  }

  if (state.products.length === 0) {
    grid.classList.add('hidden');
    emptyState.classList.remove('hidden');
    const emptyTitle = document.getElementById('emptyStateTitle');
    const emptyText = document.getElementById('emptyStateText');
    const emptyAddBtn = document.getElementById('emptyAddProductBtn');
    const emptyShowAllBtn = document.getElementById('emptyShowAllBtn');
    const isFiltered = Boolean(state.category || state.search);
    const catLabel = state.category ? (categoryLabels[state.category] || state.category) : '';

    if (emptyTitle) {
      if (state.search) {
        emptyTitle.textContent = `No matches for "${state.search}"`;
      } else if (state.category) {
        emptyTitle.textContent = `No ${catLabel} available yet`;
      } else {
        emptyTitle.textContent = 'No products available';
      }
    }
    if (emptyText) {
      emptyText.textContent = isFiltered
        ? 'Try clearing your filter or explore the rest of our organic harvest.'
        : (isAdmin
          ? 'Start by adding your organic products to the store catalog.'
          : 'Our organic catalog is being updated. Please check back soon.');
    }
    if (emptyShowAllBtn) {
      emptyShowAllBtn.classList.toggle('hidden', !isFiltered);
      emptyShowAllBtn.classList.toggle('inline-flex', isFiltered);
    }
    if (emptyAddBtn) {
      emptyAddBtn.classList.toggle('hidden', !isAdmin);
      emptyAddBtn.classList.toggle('inline-flex', isAdmin);
    }
    updateProductSchema();
    lucide.createIcons();
    return;
  }

  emptyState.classList.add('hidden');
  grid.classList.remove('hidden');

  grid.innerHTML = state.products.map((product, index) => {
    const name = escapeHtml(product.name);
    const description = escapeHtml(product.description || '');
    const category = escapeHtml(formatCategoryLabel(product.category));
    const productUrl = `/?product=${encodeURIComponent(product.id)}`;
    const hasImage = product.image && product.image.trim() !== '';
    const imgHtml = hasImage
      ? `<img src="${escapeHtml(product.image)}" alt="${name} — ${category} from Avani Life Organics" width="600" height="600" loading="${index === 0 ? 'eager' : 'lazy'}" ${index === 0 ? 'fetchpriority="high"' : ''} decoding="async" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />`
      : `<div class="w-full h-full flex flex-col items-center justify-center bg-emerald-50/70 text-forest-600">
           <i data-lucide="leaf" class="w-10 h-10 mb-1 opacity-70"></i>
           <span class="text-[10px] uppercase font-bold tracking-wider text-forest-700">${category}</span>
         </div>`;

    const stockBadge = product.stock > 0
      ? `<span class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">${product.stock} in stock</span>`
      : `<span class="text-[10px] font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">Out of Stock</span>`;

    // Only Admins see delete trash can
    const deleteBtn = isAdmin ? `
      <button 
        onclick="deleteProduct(${product.id})" 
        title="Delete product (Admin)" 
        aria-label="Delete ${name}"
        class="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/95 hover:bg-rose-50 text-stone-400 hover:text-rose-600 flex items-center justify-center shadow-sm transition-colors"
      >
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    ` : '';

    return `
      <article id="product-${product.id}" class="product-card bg-white rounded-3xl p-4 border border-stone-200/80 flex flex-col justify-between group overflow-hidden shadow-sm">
        <div>
          <!-- Product Image Container -->
          <div class="relative w-full aspect-square rounded-2xl overflow-hidden bg-stone-100 mb-3.5 border border-stone-100">
            <a href="${productUrl}" class="block w-full h-full" aria-label="View ${name}">
              ${imgHtml}
            </a>
            <div class="absolute top-2.5 left-2.5 flex items-center gap-1 pointer-events-none">
              <span class="text-[10px] font-bold uppercase tracking-wider text-forest-900 bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-full shadow-sm">
                ${category}
              </span>
            </div>
            ${deleteBtn}
          </div>

          <!-- Product Details -->
          <div class="flex items-center justify-between mb-1.5">
            ${stockBadge}
          </div>

          <h3 class="font-serif font-bold text-stone-900 text-lg leading-snug line-clamp-1 mb-1">
            <a href="${productUrl}" class="hover:text-forest-700 focus:outline-none focus-visible:underline transition-colors">${name}</a>
          </h3>

          <p class="text-stone-500 text-xs line-clamp-2 leading-relaxed mb-4 min-h-[2rem]">
            ${description}
          </p>
        </div>

        <!-- Price & Add to Cart -->
        <div class="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
          <div>
            <span class="text-[10px] text-stone-400 uppercase tracking-wider font-semibold block">Price</span>
            <span class="text-lg font-bold text-forest-800 font-serif">₹${parseFloat(product.price).toFixed(2)}</span>
          </div>

          <button 
            onclick="addToCart(${product.id})" 
            ${product.stock <= 0 ? 'disabled' : ''}
            aria-label="${product.stock <= 0 ? `${name} is out of stock` : `Add ${name} to cart`}"
            class="px-4 py-2 rounded-xl bg-forest-600 hover:bg-forest-700 active:scale-95 disabled:bg-stone-300 disabled:cursor-not-allowed text-white font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm"
          >
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Add</span>
          </button>
        </div>
      </article>
    `;
  }).join('');

  updateProductSchema();
  lucide.createIcons();
  highlightRequestedProduct();
}

// --- Admin Delete Product ---
async function deleteProduct(productId, name) {
  const product = state.products.find(item => String(item.id) === String(productId));
  const displayName = name || (product && product.name) || 'this product';
  if (!confirm(`[Admin] Remove "${displayName}" from store catalog?`)) return;

  try {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete');
    showToast(`Removed "${displayName}"`);
    fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  }
}

// --- Cart Operations ---
async function fetchCart() {
  if (!state.token) {
    const saved = localStorage.getItem('avani_guest_cart');
    state.cart = saved ? JSON.parse(saved) : [];
    updateCartUI();
    return;
  }

  try {
    const res = await fetch('/api/cart', { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      state.cart = (data.items || []).map(i => ({
        productId: i.product_id,
        name: i.name,
        price: parseFloat(i.price),
        quantity: i.quantity,
        image: i.image,
        subtotal: parseFloat(i.subtotal)
      }));
      updateCartUI();
    }
  } catch (err) {
    console.error('Cart fetch failed:', err);
  }
}

async function addToCart(productId) {
  const product = state.products.find(p => p.id === productId);
  if (!product) return;

  if (state.token) {
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ productId, quantity: 1 })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add');
      await fetchCart();
      showToast(`Added ${product.name} to cart`);
    } catch (err) {
      showToast(err.message, true);
    }
  } else {
    const existing = state.cart.find(item => item.productId === productId);
    if (existing) {
      existing.quantity += 1;
      existing.subtotal = existing.quantity * existing.price;
    } else {
      state.cart.push({
        productId,
        name: product.name,
        price: parseFloat(product.price),
        quantity: 1,
        image: product.image,
        subtotal: parseFloat(product.price)
      });
    }
    localStorage.setItem('avani_guest_cart', JSON.stringify(state.cart));
    updateCartUI();
    showToast(`Added ${product.name} to cart`);
  }
}

async function updateCartQuantity(productId, newQty) {
  if (newQty < 1) {
    return removeFromCart(productId);
  }

  if (state.token) {
    try {
      const res = await fetch(`/api/cart/${productId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ quantity: newQty })
      });
      if (res.ok) fetchCart();
    } catch (err) {
      console.error(err);
    }
  } else {
    const item = state.cart.find(i => i.productId === productId);
    if (item) {
      item.quantity = newQty;
      item.subtotal = item.quantity * item.price;
      localStorage.setItem('avani_guest_cart', JSON.stringify(state.cart));
      updateCartUI();
    }
  }
}

async function removeFromCart(productId) {
  if (state.token) {
    try {
      const res = await fetch(`/api/cart/${productId}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (res.ok) fetchCart();
    } catch (err) {
      console.error(err);
    }
  } else {
    state.cart = state.cart.filter(i => i.productId !== productId);
    localStorage.setItem('avani_guest_cart', JSON.stringify(state.cart));
    updateCartUI();
  }
  showToast('Item removed from cart');
}

function updateCartUI() {
  const badge = document.getElementById('cartBadge');
  const drawerCount = document.getElementById('drawerCount');
  const itemsContainer = document.getElementById('cartItemsList');
  const totalEl = document.getElementById('cartTotal');

  const totalCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = state.cart.reduce((sum, item) => sum + (item.quantity * item.price), 0);

  badge.textContent = totalCount;
  drawerCount.textContent = `${totalCount} item${totalCount === 1 ? '' : 's'}`;
  totalEl.textContent = `₹${subtotal.toFixed(2)}`;

  if (state.cart.length === 0) {
    itemsContainer.innerHTML = `
      <div class="py-12 text-center text-stone-400">
        <i data-lucide="shopping-bag" class="w-10 h-10 mx-auto mb-2 text-stone-300"></i>
        <p class="text-xs font-medium">Your cart is empty</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  itemsContainer.innerHTML = state.cart.map(item => `
    <div class="py-3 flex items-center justify-between gap-3">
      <div class="flex-1 min-w-0">
        <h4 class="text-xs font-bold text-stone-800 truncate">${item.name}</h4>
        <div class="text-[11px] text-stone-500">₹${item.price.toFixed(2)}</div>
      </div>

      <div class="flex items-center gap-1.5 bg-stone-100 rounded-lg p-1">
        <button onclick="updateCartQuantity(${item.productId}, ${item.quantity - 1})" class="w-5 h-5 rounded flex items-center justify-center text-stone-600 hover:bg-white text-xs font-bold transition-colors">
          -
        </button>
        <span class="w-5 text-center text-xs font-semibold">${item.quantity}</span>
        <button onclick="updateCartQuantity(${item.productId}, ${item.quantity + 1})" class="w-5 h-5 rounded flex items-center justify-center text-stone-600 hover:bg-white text-xs font-bold transition-colors">
          +
        </button>
      </div>

      <div class="text-right">
        <div class="text-xs font-bold text-stone-900">₹${(item.quantity * item.price).toFixed(2)}</div>
        <button onclick="removeFromCart(${item.productId})" class="text-[10px] text-rose-500 hover:underline">Remove</button>
      </div>
    </div>
  `).join('');

  lucide.createIcons();
}

// --- Drawer & Modal Management ---
function toggleCart(open = null) {
  const drawer = document.getElementById('cartDrawer');
  const backdrop = document.getElementById('cartDrawerBackdrop');
  const isOpen = !drawer.classList.contains('translate-x-full');
  const shouldOpen = open !== null ? open : !isOpen;

  if (shouldOpen) {
    drawer.classList.remove('translate-x-full');
    backdrop.classList.remove('opacity-0', 'pointer-events-none');
  } else {
    drawer.classList.add('translate-x-full');
    backdrop.classList.add('opacity-0', 'pointer-events-none');
  }
}

function openModal(id) {
  const modal = document.getElementById(id);
  modal.classList.remove('opacity-0', 'pointer-events-none');
}

function closeModal(id) {
  const modal = document.getElementById(id);
  modal.classList.add('opacity-0', 'pointer-events-none');
}

// --- Checkout Flow ---
function openCheckout() {
  if (state.cart.length === 0) {
    showToast('Your cart is empty', true);
    return;
  }

  if (!state.token) {
    showToast('Please sign in to place order', true);
    openModal('authModal');
    return;
  }

  toggleCart(false);
  const subtotal = state.cart.reduce((sum, item) => sum + (item.quantity * item.price), 0);
  document.getElementById('checkoutSummaryTotal').textContent = `₹${subtotal.toFixed(2)}`;

  if (state.user && state.user.address) {
    document.getElementById('shippingAddressInput').value = state.user.address;
  }

  openModal('checkoutModal');
}

async function handleCheckout(e) {
  e.preventDefault();
  const address = document.getElementById('shippingAddressInput').value.trim();
  const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
  const btn = document.getElementById('confirmOrderBtn');

  if (!address || address.length < 10) {
    showToast('Please provide a delivery address (min 10 characters)', true);
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Placing Order...';

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ shippingAddress: address, paymentMethod })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to place order');

    state.cart = [];
    updateCartUI();
    closeModal('checkoutModal');
    showToast(`Order #${data.order.id} placed successfully!`);
    await fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Confirm Order';
  }
}

// --- Customer: View Personal Orders ---
async function fetchOrders() {
  if (!state.token) {
    showToast('Please sign in to view orders', true);
    openModal('authModal');
    return;
  }

  const container = document.getElementById('ordersList');
  container.innerHTML = `<div class="py-8 text-center text-xs text-stone-500">Loading your orders...</div>`;
  openModal('ordersModal');

  try {
    const res = await fetch('/api/orders', { headers: getAuthHeaders() });
    const data = await res.json();

    if (!res.ok || data.orders.length === 0) {
      container.innerHTML = `
        <div class="py-10 text-center text-stone-400">
          <i data-lucide="package-open" class="w-10 h-10 mx-auto mb-2 text-stone-300"></i>
          <p class="text-xs font-medium">No orders placed yet</p>
        </div>
      `;
      lucide.createIcons();
      return;
    }

    container.innerHTML = data.orders.map(order => {
      const itemsHtml = (order.items || []).map(i => `
        <div class="flex justify-between text-xs py-1 text-stone-600">
          <span>${i.name} × ${i.quantity}</span>
          <span class="font-medium text-stone-900">₹${parseFloat(i.subtotal).toFixed(2)}</span>
        </div>
      `).join('');

      return `
        <div class="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2.5">
          <div class="flex items-center justify-between border-b border-stone-200 pb-2">
            <div>
              <span class="font-bold text-xs text-stone-900">Order #${order.id}</span>
              <span class="text-[11px] text-stone-400 block">${new Date(order.created_at).toLocaleDateString()}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-stone-200 text-stone-700">
                ${order.status}
              </span>
              ${order.status === 'placed' ? `
                <button onclick="cancelOrder(${order.id})" class="text-xs text-rose-600 hover:underline font-semibold">
                  Cancel
                </button>
              ` : ''}
            </div>
          </div>

          <div class="divide-y divide-stone-200/50">
            ${itemsHtml}
          </div>

          <div class="pt-2 border-t border-stone-200 flex justify-between items-center text-xs">
            <span class="text-stone-500 truncate max-w-xs">${order.shipping_address}</span>
            <span class="font-bold text-stone-900">₹${parseFloat(order.total).toFixed(2)}</span>
          </div>
        </div>
      `;
    }).join('');

    lucide.createIcons();
  } catch (err) {
    container.innerHTML = `<div class="py-8 text-center text-xs text-rose-600">Failed to load orders.</div>`;
  }
}

async function cancelOrder(orderId) {
  if (!confirm('Cancel this order?')) return;

  try {
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: 'PUT',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to cancel');
    showToast('Order cancelled');
    fetchOrders();
    fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  }
}

// --- Admin: View & Manage All Store Orders ---
async function fetchAdminOrders() {
  if (!isAdminUser()) {
    showToast('Admin privileges required', true);
    return;
  }

  const container = document.getElementById('adminOrdersList');
  container.innerHTML = `<div class="py-8 text-center text-xs text-stone-500">Loading all customer orders...</div>`;
  openModal('adminOrdersModal');

  try {
    const res = await fetch('/api/orders/admin/all', { headers: getAuthHeaders() });
    const data = await res.json();

    if (!res.ok || data.orders.length === 0) {
      container.innerHTML = `
        <div class="py-10 text-center text-stone-400">
          <i data-lucide="clipboard-list" class="w-10 h-10 mx-auto mb-2 text-stone-300"></i>
          <p class="text-xs font-medium">No customer orders placed yet</p>
        </div>
      `;
      lucide.createIcons();
      return;
    }

    container.innerHTML = data.orders.map(order => {
      const itemsHtml = (order.items || []).map(i => `
        <div class="flex justify-between text-xs py-1 text-stone-600">
          <span>${i.name} × ${i.quantity}</span>
          <span class="font-medium text-stone-900">₹${parseFloat(i.subtotal).toFixed(2)}</span>
        </div>
      `).join('');

      return `
        <div class="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-stone-200 pb-2.5 gap-2">
            <div>
              <div class="flex items-center gap-2">
                <span class="font-bold text-xs text-stone-900">Order #${order.id}</span>
                <span class="text-[11px] text-stone-500">by <strong class="text-stone-800">${order.customer_name}</strong> (${order.customer_email})</span>
              </div>
              <span class="text-[11px] text-stone-400 block">${new Date(order.created_at).toLocaleString()} • Phone: ${order.customer_phone || 'N/A'}</span>
            </div>

            <!-- Admin Status Changer -->
            <div class="flex items-center gap-2">
              <span class="text-xs text-stone-500">Status:</span>
              <select onchange="updateOrderStatus(${order.id}, this.value)" class="text-xs font-bold px-2 py-1 rounded-lg border border-stone-300 bg-white focus:outline-none">
                <option value="placed" ${order.status === 'placed' ? 'selected' : ''}>Placed</option>
                <option value="processing" ${order.status === 'processing' ? 'selected' : ''}>Processing</option>
                <option value="shipped" ${order.status === 'shipped' ? 'selected' : ''}>Shipped</option>
                <option value="delivered" ${order.status === 'delivered' ? 'selected' : ''}>Delivered</option>
                <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </div>
          </div>

          <div class="divide-y divide-stone-200/50">
            ${itemsHtml}
          </div>

          <div class="pt-2 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span class="text-stone-600">Address: <strong class="text-stone-800">${order.shipping_address}</strong></span>
            <span class="font-bold text-stone-900 text-sm">Total: ₹${parseFloat(order.total).toFixed(2)}</span>
          </div>
        </div>
      `;
    }).join('');

    lucide.createIcons();
  } catch (err) {
    container.innerHTML = `<div class="py-8 text-center text-xs text-rose-600">Failed to load customer orders.</div>`;
  }
}

// --- Admin: Update Order Status ---
async function updateOrderStatus(orderId, newStatus) {
  try {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update status');
    showToast(`Order #${orderId} marked as ${newStatus}`);
  } catch (err) {
    showToast(err.message, true);
    fetchAdminOrders();
  }
}

// --- Auth UI Management ---
function updateAuthUI() {
  const authBtnText = document.getElementById('authBtnText');
  const authBtn = document.getElementById('authBtn');
  const roleBadge = document.getElementById('roleBadge');
  const openAddProductBtn = document.getElementById('openAddProductBtn');
  const adminOrdersBtn = document.getElementById('adminOrdersBtn');
  const adminPortalLink = document.getElementById('adminPortalLink');
  const heroAddProductBtn = document.getElementById('heroAddProductBtn');

  if (state.token && state.user) {
    authBtnText.textContent = state.user.name.split(' ')[0];
    roleBadge.classList.remove('hidden');

    if (state.user.role === 'admin') {
      roleBadge.textContent = 'Admin';
      roleBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300';
      if (adminPortalLink) {
        adminPortalLink.classList.remove('hidden');
        adminPortalLink.classList.add('inline-flex');
      }
      openAddProductBtn.classList.remove('hidden');
      openAddProductBtn.classList.add('flex');
      adminOrdersBtn.classList.remove('hidden');
      adminOrdersBtn.classList.add('flex');
      heroAddProductBtn.classList.remove('hidden');
      heroAddProductBtn.classList.add('inline-flex');
    } else {
      roleBadge.textContent = 'Customer';
      roleBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300';
      if (adminPortalLink) {
        adminPortalLink.classList.add('hidden');
        adminPortalLink.classList.remove('inline-flex');
      }
      openAddProductBtn.classList.add('hidden');
      openAddProductBtn.classList.remove('flex');
      adminOrdersBtn.classList.add('hidden');
      adminOrdersBtn.classList.remove('flex');
      heroAddProductBtn.classList.add('hidden');
      heroAddProductBtn.classList.remove('inline-flex');
    }

    authBtn.onclick = () => {
      if (confirm(`Logged in as ${state.user.name} (${state.user.role.toUpperCase()}). Sign out?`)) {
        localStorage.removeItem('avani_token');
        localStorage.removeItem('avani_user');
        state.token = null;
        state.user = null;
        updateAuthUI();
        renderProducts();
        fetchCart();
        showToast('Signed out');
      }
    };
  } else {
    authBtnText.textContent = 'Sign In';
    roleBadge.classList.add('hidden');
    if (adminPortalLink) {
      adminPortalLink.classList.add('hidden');
      adminPortalLink.classList.remove('inline-flex');
    }
    openAddProductBtn.classList.add('hidden');
    openAddProductBtn.classList.remove('flex');
    adminOrdersBtn.classList.add('hidden');
    adminOrdersBtn.classList.remove('flex');
    heroAddProductBtn.classList.add('hidden');
    heroAddProductBtn.classList.remove('inline-flex');

    authBtn.onclick = () => openModal('authModal');
  }
}

// --- Sync Guest Cart to Server After Auth ---
async function syncGuestCart() {
  const saved = localStorage.getItem('avani_guest_cart');
  if (!saved || !state.token) return;
  const guestItems = JSON.parse(saved);
  for (const item of guestItems) {
    try {
      await fetch('/api/cart', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ productId: item.productId, quantity: item.quantity })
      });
    } catch (err) {
      console.error('Failed to sync guest item:', err);
    }
  }
  localStorage.removeItem('avani_guest_cart');
}

// --- Auth Login ---
async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const res = await fetch('/api/users/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('avani_token', data.token);
    localStorage.setItem('avani_user', JSON.stringify(data.user));

    closeModal('authModal');
    updateAuthUI();
    renderProducts();
    showToast(`Signed in as ${data.user.name} (${data.user.role})`);
    await syncGuestCart();
    await fetchCart();

    if (state.redirectAdminAfterLogin && data.user.role === 'admin') {
      state.redirectAdminAfterLogin = false;
      window.location.href = '/admin';
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

// --- Auth Register (Customer Account) ---
async function handleRegister(e) {
  e.preventDefault();
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPassword').value;
  const phone = document.getElementById('regPhone').value.trim();
  const address = document.getElementById('regAddress').value.trim();

  try {
    const res = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, phone, address })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('avani_token', data.token);
    localStorage.setItem('avani_user', JSON.stringify(data.user));

    closeModal('authModal');
    updateAuthUI();
    renderProducts();
    showToast(`Account created! Welcome, ${data.user.name}`);
    await syncGuestCart();
    await fetchCart();
  } catch (err) {
    showToast(err.message, true);
  }
}

// --- Admin: Add Product with Image ---
async function handleAddProduct(e) {
  e.preventDefault();

  if (!isAdminUser()) {
    showToast('Admin privileges required to publish products', true);
    return;
  }

  const name = document.getElementById('prodName').value.trim();
  const category = document.getElementById('prodCategory').value;
  const price = document.getElementById('prodPrice').value;
  const stock = document.getElementById('prodStock').value;
  const description = document.getElementById('prodDescription').value.trim();
  const fileInput = document.getElementById('prodImage');
  const btn = document.getElementById('saveProductBtn');

  const formData = new FormData();
  formData.append('name', name);
  formData.append('category', category);
  formData.append('price', price);
  formData.append('stock', stock);
  formData.append('description', description);
  if (fileInput.files[0]) {
    formData.append('image', fileInput.files[0]);
  }

  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${state.token}` },
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add product');

    closeModal('addProductModal');
    document.getElementById('addProductForm').reset();
    showToast(`Product "${name}" added!`);
    await fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Product';
  }
}

// --- Filters & Search Controls ---
function updateFilterSummary() {
  const summary = document.getElementById('filterSummary');
  const text = document.getElementById('filterSummaryText');

  if (state.category || state.search) {
    summary.classList.remove('hidden');
    summary.classList.add('flex');
    const parts = [];
    if (state.category) parts.push(`Category: "${state.category}"`);
    if (state.search) parts.push(`Search: "${state.search}"`);
    text.textContent = `Filtered by ${parts.join(', ')} (${state.products.length} found)`;
  } else {
    summary.classList.add('hidden');
    summary.classList.remove('flex');
  }
}

window.resetFilters = function() {
  state.category = '';
  state.search = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('mobileSearchInput').value = '';
  document.querySelectorAll('.category-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.category === '');
  });
  fetchProducts();
};

// --- Initialization & Event Listeners ---
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();

  // Search input listeners
  const searchInput = document.getElementById('searchInput');
  const mobileSearchInput = document.getElementById('mobileSearchInput');
  const clearBtn = document.getElementById('clearSearchBtn');

  function onSearchChange(val) {
    state.search = val.trim();
    if (state.search) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
    fetchProducts();
  }

  let debounceTimer;
  const debouncedSearch = (e) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => onSearchChange(e.target.value), 300);
  };

  searchInput.addEventListener('input', debouncedSearch);
  mobileSearchInput.addEventListener('input', debouncedSearch);

  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    mobileSearchInput.value = '';
    clearBtn.classList.add('hidden');
    state.search = '';
    fetchProducts();
  });

  // Category filter tabs
  document.getElementById('categoryTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.category-pill');
    if (!btn) return;
    document.querySelectorAll('.category-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.category = btn.dataset.category;
    fetchProducts();
  });

  // Sort dropdown
  document.getElementById('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    fetchProducts();
  });

  document.getElementById('resetFiltersBtn').addEventListener('click', window.resetFilters);

  // Cart Drawer open/close
  document.getElementById('cartBtn').addEventListener('click', () => toggleCart(true));
  document.getElementById('closeCartBtn').addEventListener('click', () => toggleCart(false));
  document.getElementById('cartDrawerBackdrop').addEventListener('click', () => toggleCart(false));

  // Checkout modal
  document.getElementById('proceedToCheckoutBtn').addEventListener('click', openCheckout);
  document.getElementById('closeCheckoutBtn').addEventListener('click', () => closeModal('checkoutModal'));
  document.getElementById('checkoutForm').addEventListener('submit', handleCheckout);

  // Customer Orders modal
  document.getElementById('ordersBtn').addEventListener('click', fetchOrders);
  document.getElementById('closeOrdersBtn').addEventListener('click', () => closeModal('ordersModal'));

  // Admin Orders modal
  document.getElementById('adminOrdersBtn').addEventListener('click', fetchAdminOrders);
  document.getElementById('closeAdminOrdersBtn').addEventListener('click', () => closeModal('adminOrdersModal'));

  // Auth modal tabs
  const loginTab = document.getElementById('loginTabBtn');
  const regTab = document.getElementById('registerTabBtn');
  const loginForm = document.getElementById('loginForm');
  const regForm = document.getElementById('registerForm');

  loginTab.addEventListener('click', () => {
    loginTab.className = 'flex-1 pb-2.5 text-sm font-bold border-b-2 border-forest-600 text-forest-700';
    regTab.className = 'flex-1 pb-2.5 text-sm font-bold border-b-2 border-transparent text-stone-400 hover:text-stone-600';
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
  });

  regTab.addEventListener('click', () => {
    regTab.className = 'flex-1 pb-2.5 text-sm font-bold border-b-2 border-forest-600 text-forest-700';
    loginTab.className = 'flex-1 pb-2.5 text-sm font-bold border-b-2 border-transparent text-stone-400 hover:text-stone-600';
    regForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  });

  document.getElementById('closeAuthBtn').addEventListener('click', () => closeModal('authModal'));
  loginForm.addEventListener('submit', handleLogin);
  regForm.addEventListener('submit', handleRegister);

  // Add Product modal (Admin only)
  const openAdd = () => {
    if (!isAdminUser()) {
      showToast('Admin sign-in required to add products', true);
      openModal('authModal');
    } else {
      openModal('addProductModal');
    }
  };

  document.getElementById('openAddProductBtn').addEventListener('click', openAdd);
  document.getElementById('heroAddProductBtn').addEventListener('click', openAdd);
  document.getElementById('closeAddProductBtn').addEventListener('click', () => closeModal('addProductModal'));
  document.getElementById('addProductForm').addEventListener('submit', handleAddProduct);

  // Close modals on Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      toggleCart(false);
      closeModal('checkoutModal');
      closeModal('authModal');
      closeModal('ordersModal');
      closeModal('adminOrdersModal');
      closeModal('addProductModal');
    }
  });

  // Apply shareable/deep-link query params before the first product load
  const urlParams = new URLSearchParams(window.location.search);

  const initialSearch = (urlParams.get('search') || '').trim();
  if (initialSearch) {
    state.search = initialSearch;
    searchInput.value = initialSearch;
    mobileSearchInput.value = initialSearch;
    clearBtn.classList.remove('hidden');
  }

  const initialCategory = (urlParams.get('category') || '').trim();
  if (Object.prototype.hasOwnProperty.call(categoryLabels, initialCategory)) {
    state.category = initialCategory;
    document.querySelectorAll('.category-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.category === initialCategory);
    });
  }

  const initialSort = urlParams.get('sort') || '';
  if (initialSort === 'price_low' || initialSort === 'price_high') {
    state.sort = initialSort;
    document.getElementById('sortSelect').value = initialSort;
  }

  const initialProduct = urlParams.get('product') || '';
  if (/^\d+$/.test(initialProduct)) {
    state.highlightProductId = initialProduct;
  }

  // Initial loads
  updateAuthUI();
  fetchProducts();
  fetchCart();

  // If redirected from /admin while signed out, open the single Sign In modal
  if (urlParams.get('signin') === '1' && !state.token) {
    state.redirectAdminAfterLogin = true;
    openModal('authModal');
    window.history.replaceState({}, '', '/');
  }
});
