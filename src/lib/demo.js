const STORAGE_KEY = 'nabdjo-demo-data-v1';

const now = Date.now();
const ago = (hours) => new Date(now - hours * 60 * 60 * 1000).toISOString();

export function createDemoData() {
  const restaurants = [
    { id: 'demo-r1', name: 'مطعم مذاق البلد', type: 'وجبات سريعة', code: 'NBJ-1042', status: 'active', created_at: ago(24 * 40) },
    { id: 'demo-r2', name: 'بيت البيتزا', type: 'بيتزا ومخبوزات', code: 'NBJ-1043', status: 'active', created_at: ago(24 * 22) },
    { id: 'demo-r3', name: 'شاورما الساحة', type: 'شاورما', code: 'NBJ-1044', status: 'paused', created_at: ago(24 * 9) },
  ];
  const products = [
    { id: 'p1', name: 'شاورما عربي', category: 'الشاورما', price: 3.00, is_active: true },
    { id: 'p2', name: 'وجبة بروستد', category: 'الدجاج والبروستد', price: 4.50, is_active: true },
    { id: 'p3', name: 'برغر كلاسيك', category: 'البرغر', price: 3.25, is_active: true },
    { id: 'p4', name: 'بطاطا مقلية', category: 'المقبلات', price: 1.00, is_active: true },
    { id: 'p5', name: 'بيتزا خضار', category: 'البيتزا', price: 4.00, is_active: true },
    { id: 'p6', name: 'كولا', category: 'المشروبات', price: 0.50, is_active: true },
  ];
  const customers = [
    { id: 'c1', name: 'أحمد خالد', phone: '0790001122', notes: 'يفضل الطلبات السريعة', created_at: ago(24 * 15) },
    { id: 'c2', name: 'سارة محمود', phone: '0780002233', notes: '', created_at: ago(24 * 9) },
    { id: 'c3', name: 'عمر علي', phone: '0770003344', notes: '', created_at: ago(24 * 5) },
    { id: 'c4', name: 'ليان محمد', phone: '0790004455', notes: 'عميلة متكررة', created_at: ago(24 * 2) },
  ];
  const saleSeeds = [
    [['p1', 2], ['p6', 2]], [['p2', 1], ['p4', 1]], [['p3', 2]], [['p1', 1], ['p4', 2]],
    [['p5', 1], ['p6', 2]], [['p2', 2]], [['p1', 3]], [['p3', 1], ['p6', 1]],
    [['p4', 3], ['p6', 2]], [['p5', 2]], [['p1', 2]], [['p2', 1], ['p4', 1]],
  ];
  const sales = saleSeeds.map((seed, index) => {
    const items = seed.map(([id, quantity]) => {
      const product = products.find((item) => item.id === id);
      return { product_id: product.id, product_name: product.name, quantity, unit_price: product.price, line_total: quantity * product.price };
    });
    return {
      id: 's' + (index + 1),
      customer_id: index % 3 === 0 ? 'c' + ((index % 4) + 1) : null,
      customer_name: index % 3 === 0 ? customers[index % 4].name : 'عميل نقدي',
      payment_method: index % 2 ? 'cash' : 'card',
      notes: '',
      total_amount: items.reduce((sum, item) => sum + item.line_total, 0),
      created_at: ago(index * 3 + 1),
      items,
    };
  });
  return {
    restaurants,
    activeRestaurantId: 'demo-r1',
    workspaces: {
      'demo-r1': { products, customers, sales },
      'demo-r2': {
        products: products.slice(0, 3),
        customers: customers.slice(0, 2),
        sales: sales.slice(0, 4),
      },
      'demo-r3': { products: [], customers: [], sales: [] },
    },
  };
}

export function loadDemoData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.restaurants) && parsed.workspaces) return parsed;
    }
  } catch (error) {
    console.warn('Could not load demo data:', error);
  }
  return createDemoData();
}

export function saveDemoData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.warn('Could not save demo data:', error);
  }
}