// Avani Organics — Dedicated Admin Portal Logic

const adminState = {
  token: localStorage.getItem('avani_token') || null,
  user: JSON.parse(localStorage.getItem('avani_user') || 'null'),
  products: [],
  orders: [],
  search: '',
  category: '',
  orderStatusFilter: '',
};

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

function authHeaders(isJson = true) {
  const headers = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (adminState.token) headers['Authorization'] = `Bearer ${adminState.token}`;
  return headers;
}

function showLoginView(errorMsg = '') {
  document.getElementById('adminLoginView').classList.remove('hidden');
  document.getElementById('adminDashboard').classList.add('hidden');
  const errBox = document.getElementById('loginErrorBox');
  if (errorMsg) {
    errBox.textContent = errorMsg;
    errBox.classList.remove('hidden');
  } else {
    errBox.classList.add('hidden');
  }
}

function showDashboardView() {
  document.getElementById('adminLoginView').classList.add('hidden');
  document.getElementById('adminDashboard').classList.remove('hidden');
  document.getElementById('adminUserLabel').textContent = `${adminState.user.name} (${adminState.user.email})`;
  loadAllData();
}

// Verify existing token with the backend so stale or customer tokens cannot enter
async function verifyAdminSession() {
  if (!adminState.token) {
    showLoginView();
    return;
  }

  try {
    const res = await fetch('/api/users/profile', { headers: authHeaders() });
    if (!res.ok) throw new Error('Session expired');
    const profile = await res.json();

    if (profile.role !== 'admin') {
      showLoginView('Signed-in account is a customer. Please sign in with an admin account.');
      return;
    }

    adminState.user = profile;
    localStorage.setItem('avani_user', JSON.stringify(profile));
    showDashboardView();
  } catch (err) {
    localStorage.removeItem('avani_token');
    localStorage.removeItem('avani_user');
    adminState.token = null;
    adminState.user = null;
    showLoginView();
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPassword').value;
  const btn = document.getElementById('adminLoginBtn');
  const errBox = document.getElementById('loginErrorBox');

  errBox.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const res = await fetch('/api/users/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');

    if (!data.user || data.user.role !== 'admin') {
      throw new Error('Access denied: this account does not have admin privileges.');
    }

    adminState.token = data.token;
    adminState.user = data.user;
    localStorage.setItem('avani_token', data.token);
    localStorage.setItem('avani_user', JSON.stringify(data.user));
    showDashboardView();
    showToast(`Welcome, ${data.user.name}`);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In to Admin Portal';
  }
}

async function loadAllData() {
  await Promise.all([fetchProducts(), fetchOrders()]);
  updateStats();
}

async function fetchProducts() {
  try {
    const params = new URLSearchParams();
    if (adminState.category) params.append('category', adminState.category);
    if (adminState.search) params.append('search', adminState.search);

    const res = await fetch(`/api/products?${params.toString()}`);
    const data = await res.json();
    adminState.products = data.products || [];
    renderProductsTable();
    updateStats();
  } catch (err) {
    showToast('Failed to load products', true);
  }
}

async function fetchOrders() {
  try {
    const res = await fetch('/api/orders/admin/all', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load orders');
    adminState.orders = data.orders || [];
    renderOrders();
    updateStats();
  } catch (err) {
    showToast(err.message, true);
  }
}

function updateStats() {
  document.getElementById('statProducts').textContent = adminState.products.length;
  const lowStock = adminState.products.filter(p => Number(p.stock) <= 5).length;
  document.getElementById('statLowStock').textContent = lowStock;

  document.getElementById('statOrders').textContent = adminState.orders.length;
  const revenue = adminState.orders
    .filter(o => o.status !== 'cancelled')
    .reduce((sum, o) => sum + parseFloat(o.total || 0), 0);
  document.getElementById('statRevenue').textContent = `₹${revenue.toFixed(2)}`;
}

function renderProductsTable() {
  const tbody = document.getElementById('adminProductsTable');
  const empty = document.getElementById('adminProductsEmpty');

  if (adminState.products.length === 0) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = adminState.products.map(p => {
    const thumb = p.image && p.image.trim() !== ''
      ? `<img src="${p.image}" alt="${p.name}" class="w-10 h-10 rounded-lg object-cover border border-stone-200 shrink-0" />`
      : `<div class="w-10 h-10 rounded-lg bg-emerald-50 text-forest-600 flex items-center justify-center shrink-0"><i data-lucide="leaf" class="w-4 h-4"></i></div>`;

    const stockClass = Number(p.stock) <= 0
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : Number(p.stock) <= 5
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

    return `
      <tr class="hover:bg-stone-50/70 transition-colors">
        <td class="py-3 px-4">
          <div class="flex items-center gap-3">
            ${thumb}
            <div class="min-w-0">
              <div class="font-bold text-stone-900 truncate max-w-xs">${p.name}</div>
              <div class="text-[11px] text-stone-400 truncate max-w-xs">${p.description || 'No description'}</div>
            </div>
          </div>
        </td>
        <td class="py-3 px-4">
          <span class="uppercase text-[10px] font-bold tracking-wider px-2 py-1 rounded-md bg-stone-100 text-stone-700">${p.category}</span>
        </td>
        <td class="py-3 px-4 font-bold text-stone-900">₹${parseFloat(p.price).toFixed(2)}</td>
        <td class="py-3 px-4">
          <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${stockClass}">${p.stock}</span>
        </td>
        <td class="py-3 px-4 text-right whitespace-nowrap">
          <button onclick="openEditProduct(${p.id})" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-700 hover:border-forest-500 hover:text-forest-700 font-semibold mr-1.5 transition-colors">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            <span>Edit</span>
          </button>
          <button onclick="deleteProduct(${p.id})" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 font-semibold transition-colors">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            <span>Delete</span>
          </button>
        </td>
      </tr>
    `;
  }).join('');

  lucide.createIcons();
}

function renderOrders() {
  const container = document.getElementById('adminOrdersContainer');
  const filtered = adminState.orderStatusFilter
    ? adminState.orders.filter(o => o.status === adminState.orderStatusFilter)
    : adminState.orders;

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-stone-200 py-14 text-center text-stone-400 text-xs">
        No orders match this filter.
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(order => {
    const itemsHtml = (order.items || []).map(i => `
      <div class="flex justify-between text-xs py-1 text-stone-600">
        <span>${i.name} × ${i.quantity}</span>
        <span class="font-medium text-stone-900">₹${parseFloat(i.subtotal).toFixed(2)}</span>
      </div>
    `).join('');

    const isCancelled = order.status === 'cancelled';

    return `
      <div class="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-stone-100 pb-3 gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-bold text-sm text-stone-900">Order #${order.id}</span>
              <span class="text-xs text-stone-500">• ${order.customer_name} (${order.customer_email})</span>
            </div>
            <div class="text-[11px] text-stone-400 mt-0.5">
              ${new Date(order.created_at).toLocaleString()} • Phone: ${order.customer_phone || 'N/A'} • Payment: ${(order.payment_method || 'cod').toUpperCase()}
            </div>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-xs text-stone-500">Status:</span>
            <select onchange="updateOrderStatus(${order.id}, this.value)" ${isCancelled ? 'disabled' : ''} class="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white focus:outline-none disabled:bg-stone-100 disabled:text-stone-500">
              <option value="placed" ${order.status === 'placed' ? 'selected' : ''}>Placed</option>
              <option value="processing" ${order.status === 'processing' ? 'selected' : ''}>Processing</option>
              <option value="shipped" ${order.status === 'shipped' ? 'selected' : ''}>Shipped</option>
              <option value="delivered" ${order.status === 'delivered' ? 'selected' : ''}>Delivered</option>
              <option value="cancelled" ${order.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
            </select>
          </div>
        </div>

        <div class="divide-y divide-stone-100">
          ${itemsHtml}
        </div>

        <div class="pt-2 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span class="text-stone-600">Shipping: <strong class="text-stone-800">${order.shipping_address}</strong></span>
          <span class="font-bold text-forest-800 text-sm">Total: ₹${parseFloat(order.total).toFixed(2)}</span>
        </div>
      </div>
    `;
  }).join('');
}

// --- Create / Edit Product Modal ---
function openProductModal() {
  document.getElementById('editingProductId').value = '';
  document.getElementById('productForm').reset();
  document.getElementById('productModalTitle').textContent = 'Add Product';
  document.getElementById('productModalSubtitle').textContent = 'Add an organic product to your store catalog';
  document.getElementById('saveProductBtn').textContent = 'Publish Product';
  document.getElementById('imagePreviewWrap').classList.add('hidden');
  document.getElementById('productModal').classList.remove('opacity-0', 'pointer-events-none');
}

window.openEditProduct = function(productId) {
  const p = adminState.products.find(item => item.id === productId);
  if (!p) return;

  document.getElementById('editingProductId').value = p.id;
  document.getElementById('prodName').value = p.name;
  document.getElementById('prodCategory').value = p.category;
  document.getElementById('prodPrice').value = parseFloat(p.price);
  document.getElementById('prodStock').value = p.stock;
  document.getElementById('prodDescription').value = p.description || '';
  document.getElementById('prodImage').value = '';

  if (p.image && p.image.trim() !== '') {
    document.getElementById('imagePreview').src = p.image;
    document.getElementById('imagePreviewWrap').classList.remove('hidden');
  } else {
    document.getElementById('imagePreviewWrap').classList.add('hidden');
  }

  document.getElementById('productModalTitle').textContent = `Edit Product #${p.id}`;
  document.getElementById('productModalSubtitle').textContent = 'Update details, stock, or upload a replacement image';
  document.getElementById('saveProductBtn').textContent = 'Update Product';
  document.getElementById('productModal').classList.remove('opacity-0', 'pointer-events-none');
};

function closeProductModal() {
  document.getElementById('productModal').classList.add('opacity-0', 'pointer-events-none');
}

async function handleSaveProduct(e) {
  e.preventDefault();
  const editId = document.getElementById('editingProductId').value;
  const isEdit = Boolean(editId);

  const formData = new FormData();
  formData.append('name', document.getElementById('prodName').value.trim());
  formData.append('category', document.getElementById('prodCategory').value);
  formData.append('price', document.getElementById('prodPrice').value);
  formData.append('stock', document.getElementById('prodStock').value);
  formData.append('description', document.getElementById('prodDescription').value.trim());

  const fileInput = document.getElementById('prodImage');
  if (fileInput.files[0]) {
    formData.append('image', fileInput.files[0]);
  }

  const btn = document.getElementById('saveProductBtn');
  btn.disabled = true;
  btn.textContent = isEdit ? 'Updating...' : 'Saving...';

  try {
    const res = await fetch(isEdit ? `/api/products/${editId}` : '/api/products', {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Authorization': `Bearer ${adminState.token}` },
      body: formData
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.details ? data.details.join(', ') : (data.error || 'Failed to save product');
      throw new Error(msg);
    }

    closeProductModal();
    showToast(isEdit ? 'Product updated!' : 'Product added to catalog!');
    await fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = isEdit ? 'Update Product' : 'Publish Product';
  }
}

window.deleteProduct = async function(productId) {
  const p = adminState.products.find(item => item.id === productId);
  if (!confirm(`Delete "${p ? p.name : 'this product'}" from catalog?`)) return;

  try {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete');
    showToast('Product deleted');
    await fetchProducts();
  } catch (err) {
    showToast(err.message, true);
  }
};

window.updateOrderStatus = async function(orderId, newStatus) {
  try {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update status');
    showToast(`Order #${orderId} updated to ${newStatus}`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
    await fetchOrders();
  }
};

// --- Event Wiring ---
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();

  document.getElementById('adminLoginForm').addEventListener('submit', handleAdminLogin);
  document.getElementById('adminLogoutBtn').addEventListener('click', () => {
    localStorage.removeItem('avani_token');
    localStorage.removeItem('avani_user');
    adminState.token = null;
    adminState.user = null;
    showLoginView();
    showToast('Signed out');
  });

  // Tab switching
  const tabProducts = document.getElementById('tabProductsBtn');
  const tabOrders = document.getElementById('tabOrdersBtn');
  const productsPanel = document.getElementById('productsPanel');
  const ordersPanel = document.getElementById('ordersPanel');

  tabProducts.addEventListener('click', () => {
    tabProducts.className = 'pb-3 text-sm font-bold border-b-2 border-forest-600 text-forest-700 flex items-center gap-2';
    tabOrders.className = 'pb-3 text-sm font-bold border-b-2 border-transparent text-stone-400 hover:text-stone-700 flex items-center gap-2';
    productsPanel.classList.remove('hidden');
    ordersPanel.classList.add('hidden');
  });

  tabOrders.addEventListener('click', () => {
    tabOrders.className = 'pb-3 text-sm font-bold border-b-2 border-forest-600 text-forest-700 flex items-center gap-2';
    tabProducts.className = 'pb-3 text-sm font-bold border-b-2 border-transparent text-stone-400 hover:text-stone-700 flex items-center gap-2';
    ordersPanel.classList.remove('hidden');
    productsPanel.classList.add('hidden');
  });

  // Product filters
  let searchTimer;
  document.getElementById('adminSearchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      adminState.search = e.target.value.trim();
      fetchProducts();
    }, 300);
  });

  document.getElementById('adminCategoryFilter').addEventListener('change', (e) => {
    adminState.category = e.target.value;
    fetchProducts();
  });

  // Order status filters
  document.getElementById('orderStatusFilters').addEventListener('click', (e) => {
    const btn = e.target.closest('.order-filter-btn');
    if (!btn) return;
    document.querySelectorAll('.order-filter-btn').forEach(b => {
      b.className = 'order-filter-btn px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-stone-200 text-stone-600';
    });
    btn.className = 'order-filter-btn px-3 py-1.5 rounded-full text-xs font-semibold bg-forest-600 text-white';
    adminState.orderStatusFilter = btn.dataset.status;
    renderOrders();
  });

  document.getElementById('refreshOrdersBtn').addEventListener('click', loadAllData);

  // Product modal events
  document.getElementById('openCreateProductBtn').addEventListener('click', openProductModal);
  document.getElementById('closeProductModalBtn').addEventListener('click', closeProductModal);
  document.getElementById('productForm').addEventListener('submit', handleSaveProduct);

  // Instant preview when choosing a file
  document.getElementById('prodImage').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('imagePreview').src = reader.result;
      document.getElementById('imagePreviewWrap').classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeProductModal();
  });

  verifyAdminSession();
});
