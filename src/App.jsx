import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownLeft, ArrowLeft, ArrowUpLeft, BadgeCheck, BarChart3,
  Bell, CalendarDays, Check, ChevronDown, ChevronLeft, CircleDollarSign,
  Clock3, Download, Eye, FileSpreadsheet, LayoutDashboard, LogOut, Menu,
  ArrowLeftRight, RefreshCw, MailCheck, ImagePlus, ClipboardList,
  MoreHorizontal, Package, Plus, ReceiptText, Search, Settings, ShieldCheck,
  ShoppingBag, Store, TrendingDown, TrendingUp, Users, UserRound, Pencil, KeyRound, Utensils, Wallet,
  X, Zap,
} from 'lucide-react';
import {
  activateLoginSupabaseClient, activateSupabaseAccount, forgetSupabaseAccount,
  getActiveSupabaseClient, getActiveSupabaseStorageKey, isSupabaseConfigured, supabase,
} from './lib/supabase';
import { loadDemoData, saveDemoData } from './lib/demo';

const demoEnabled = import.meta.env.VITE_ENABLE_DEMO_MODE === 'true';

const money = (value) => new Intl.NumberFormat('ar-JO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
}).format(Number(value || 0)) + ' د.أ';

const dateTime = (value) => new Intl.DateTimeFormat('ar-JO', {
  timeZone: 'Asia/Amman',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date(value));

const dateLabel = (value) => new Intl.DateTimeFormat('ar-JO', {
  timeZone: 'Asia/Amman',
  day: '2-digit',
  month: 'short',
}).format(new Date(value));


const authErrorMessage = (error, fallback) => {
  const message = String(error?.message || error || '');
  const code = String(error?.code || '').toLowerCase();
  if (code === 'over_email_send_rate_limit' || /email rate limit exceeded|over_email_send_rate_limit/i.test(message)) {
    return 'تجاوزت خدمة البريد الحالية حد الإرسال المسموح. لم يتم إرسال رسالة جديدة. لا تكرر المحاولة؛ يلزم ربط SMTP مخصص من إعدادات Supabase حتى تعمل رسائل استعادة كلمة المرور وتأكيد الحسابات بشكل موثوق.';
  }
  if (/localhost|127\.0\.0\.1/i.test(message)) {
    return 'رابط البريد غير مضبوط على الموقع المنشور. يجب أن يعود إلى https://mrtzttes001-creator.github.io/Nabdjo/ وليس إلى localhost.';
  }
  return message || fallback;
};

const todayLabel = new Intl.DateTimeFormat('ar-JO', {
  timeZone: 'Asia/Amman',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
}).format(new Date());

const navManager = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'sales', label: 'المبيعات', icon: ReceiptText },
  { id: 'products', label: 'الأصناف', icon: Utensils },
  { id: 'analytics', label: 'التحليلات', icon: BarChart3 },
  { id: 'reports', label: 'التقارير', icon: FileSpreadsheet },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

const navPlatform = [
  { id: 'platform', label: 'ملخص المنصة', icon: LayoutDashboard },
  { id: 'restaurants', label: 'المطاعم', icon: Store },
  { id: 'applications', label: 'طلبات الانضمام', icon: ClipboardList },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

function App() {
  const [demoData, setDemoData] = useState(loadDemoData);
  const [demoMode, setDemoMode] = useState('platform');
  const [portal, setPortal] = useState(() => new URLSearchParams(window.location.search).get('portal') === 'platform' ? 'platform' : 'restaurant');
  const portalRef = useRef(portal);
  const [view, setView] = useState('platform');
  const [session, setSession] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(() => new URLSearchParams(window.location.search).get('auth') === 'recovery');
  const [authStorageKey, setAuthStorageKey] = useState(getActiveSupabaseStorageKey);
  const [loginEmail, setLoginEmail] = useState('');
  const [rememberedAccounts, setRememberedAccounts] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nabdjo.rememberedAccounts') || '[]').filter((item) => item && typeof item.email === 'string' && ['platform','restaurant'].includes(item.portal)); }
    catch { return []; }
  });
  const [account, setAccount] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [applications, setApplications] = useState([]);
  const [registrationInfo, setRegistrationInfo] = useState(null);
  const [platformMetrics, setPlatformMetrics] = useState({
    today_sales: 0, today_customers: 0, today_revenue: 0, total_sales: 0,
    total_revenue: 0, total_restaurants: 0, active_restaurants: 0,
    paused_restaurants: 0, total_products: 0, sales_last_7_days: [], recent_activity: [],
  });
  const [platformMetricsError, setPlatformMetricsError] = useState('');
  const [workspace, setWorkspace] = useState({ products: [], customers: [], sales: [], metrics: null });
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState('');
  const [selectedRestaurant, setSelectedRestaurant] = useState(null);
  const [query, setQuery] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    if (demoEnabled) saveDemoData(demoData);
  }, [demoData]);

  useEffect(() => {
    try { localStorage.setItem('nabdjo.rememberedAccounts', JSON.stringify(rememberedAccounts.slice(0, 8))); }
    catch { /* Storage can be unavailable in private browsing. */ }
  }, [rememberedAccounts]);

  const loadPlatformMetrics = async (authClient = getActiveSupabaseClient()) => {
    const { data, error: metricsError } = await authClient.rpc('get_platform_dashboard_metrics');
    if (metricsError) throw metricsError;
    if (authClient === getActiveSupabaseClient()) setPlatformMetrics(data || {});
    return data;
  };

  const invokeRestaurantAdmin = async (payload, authClient = getActiveSupabaseClient()) => {
    const { data, error: invokeError } = await authClient.functions.invoke('manage-restaurant-admin', { body: payload });
    if (invokeError) {
      let message = invokeError.message || 'تعذر تنفيذ إجراء إدارة المطعم';
      const response = invokeError.context;
      if (response && typeof response.clone === 'function') {
        try {
          const result = await response.clone().json();
          if (typeof result?.error === 'string' && result.error.trim()) message = result.error;
        } catch { /* Retain the original function error. */ }
      }
      throw new Error(message);
    }
    if (!data?.success) throw new Error(data?.error || 'لم يكتمل الإجراء.');
    return data;
  };

  const loadManagedRestaurants = async (authClient = getActiveSupabaseClient()) => {
    const data = await invokeRestaurantAdmin({ action: 'list' }, authClient);
    const rows = data.restaurants || [];
    if (authClient === getActiveSupabaseClient()) setRestaurants(rows);
    return rows;
  };

  const loadRegistrationApplications = async (authClient = getActiveSupabaseClient()) => {
    const data = await invokeRestaurantAdmin({ action: 'list_applications' }, authClient);
    const rows = data.applications || [];
    if (authClient === getActiveSupabaseClient()) setApplications(rows);
    return rows;
  };

  const changePortal = (nextPortal) => {
    portalRef.current = nextPortal;
    setPortal(nextPortal);
    setError('');
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('portal', nextPortal);
    window.history.replaceState({}, '', nextUrl);
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let active = true;
    const authClient = getActiveSupabaseClient();
    const start = async () => {
      const { data } = await authClient.auth.getSession();
      if (!active || authClient !== getActiveSupabaseClient()) return;
      if (data.session) {
        setSession(data.session);
        const recoveryRequested = new URLSearchParams(window.location.search).get('auth') === 'recovery';
        if (recoveryRequested) {
          setRecoveryMode(true);
          portalRef.current = 'platform';
          setPortal('platform');
          setLoginEmail(data.session.user.email || '');
          setLoading(false);
        } else {
          await loadAccount(data.session, authClient);
        }
      } else {
        setLoading(false);
      }
    };
    start().catch((err) => {
      if (active && authClient === getActiveSupabaseClient()) {
        setError(err.message || 'تعذر استعادة الجلسة');
        setLoading(false);
      }
    });
    const { data: listener } = authClient.auth.onAuthStateChange((event, nextSession) => {
      if (!active || authClient !== getActiveSupabaseClient()) return;
      setSession(nextSession);
      const recoveryRequested = event === 'PASSWORD_RECOVERY' ||
        new URLSearchParams(window.location.search).get('auth') === 'recovery';
      if (nextSession && recoveryRequested) {
        setRecoveryMode(true);
        portalRef.current = 'platform';
        setPortal('platform');
        setLoginEmail(nextSession.user.email || '');
        setLoading(false);
        return;
      }
      if (nextSession) {
        setTimeout(() => {
          if (active && authClient === getActiveSupabaseClient()) {
            loadAccount(nextSession, authClient).catch((err) => setError(err.message || 'تعذر تحميل الحساب'));
          }
        }, 0);
      } else {
        setAccount(null);
        setRestaurant(null);
        setWorkspace({ products: [], customers: [], sales: [], metrics: null });
      }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [authStorageKey]);

  useEffect(() => {
    if (!isSupabaseConfigured || account?.role !== 'platform_admin') return undefined;
    let active = true;
    const refreshMetrics = async () => {
      try {
        await loadPlatformMetrics();
        if (active) setPlatformMetricsError('');
      } catch (metricsError) {
        if (active) setPlatformMetricsError(metricsError.message || 'تعذر تحديث نشاط المنصة');
      }
    };
    refreshMetrics();
    const timer = window.setInterval(refreshMetrics, 30000);
    window.addEventListener('focus', refreshMetrics);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshMetrics);
    };
  }, [account?.role]);

  const loadAccount = async (currentSession, authClient = getActiveSupabaseClient()) => {
    const isCurrentClient = () => authClient === getActiveSupabaseClient();
    if (!isCurrentClient()) return;
    setLoading(true);
    try {
      const { data: profile, error: profileError } = await authClient
        .from('profiles').select('id, full_name, role').eq('id', currentSession.user.id).single();
      if (!isCurrentClient()) return;
      if (profileError) throw profileError;
      const expectedRole = portalRef.current === 'platform' ? 'platform_admin' : 'restaurant_manager';
      if (profile.role !== expectedRole) {
        throw new Error(portalRef.current === 'platform'
          ? 'هذا الحساب ليس حساب مدير المنصة. استخدم بوابة المطعم أو حساب المدير الصحيح.'
          : 'هذا الحساب ليس مرتبطاً بدور إدارة مطعم. استخدم بوابة مدير المنصة أو حساب المطعم الصحيح.');
      }
      setAccount({ ...profile, email: currentSession.user.email });
      if (profile.role === 'platform_admin') {
        await loadManagedRestaurants(authClient);
        if (!isCurrentClient()) return;
        await loadRegistrationApplications(authClient);
        if (!isCurrentClient()) return;
        await loadPlatformMetrics(authClient);
        if (!isCurrentClient()) return;
        setView('platform');
      } else {
        const { data: membership, error: memberError } = await authClient
          .from('restaurant_memberships')
          .select('restaurant_id, restaurants(id, name, restaurant_type, code, status, owner_name, owner_phone, governorate, logo_url)')
          .eq('user_id', currentSession.user.id).eq('is_active', true).limit(1).maybeSingle();
        if (!isCurrentClient()) return;
        if (memberError) throw memberError;
        if (!membership?.restaurants) {
          const { data: application, error: applicationError } = await authClient.functions.invoke('complete-restaurant-registration', { body: {} });
          if (applicationError) throw applicationError;
          if (application?.status && application.status !== 'no_application') {
            if (!isCurrentClient()) return;
            setRegistrationInfo(application);
            setView('registration-status');
            return;
          }
          throw new Error('هذا الحساب غير مرتبط بمطعم نشط ولا يوجد طلب تسجيل. تواصل مع مدير المنصة.');
        }
        setRegistrationInfo(null);
        if (membership.restaurants.status !== 'active') throw new Error('حساب المطعم موقوف حالياً. تواصل مع مدير المنصة.');
        setRestaurant(membership.restaurants);
        await loadWorkspace(membership.restaurant_id, authClient);
        if (!isCurrentClient()) return;
        setView('overview');
      }
      const rememberedEntry = {
        email: currentSession.user.email,
        portal: profile.role === 'platform_admin' ? 'platform' : 'restaurant',
      };
      setRememberedAccounts((current) => [
        rememberedEntry,
        ...current.filter((item) => item.email.toLowerCase() !== rememberedEntry.email.toLowerCase()),
      ].slice(0, 8));
    } catch (loadError) {
      if (!isCurrentClient()) return;
      setAccount(null);
      setRestaurant(null);
      const message = loadError.message || 'تعذر تحميل الحساب';
      const invalidAccount = message.includes('هذا الحساب ليس') ||
        message.includes('غير مرتبط بمطعم نشط') ||
        message.includes('حساب المطعم موقوف');
      if (invalidAccount) {
        setSession(null);
        await authClient.auth.signOut({ scope: 'local' }).catch(() => {});
      }
      setError(message);
      throw loadError;
    } finally {
      if (isCurrentClient()) setLoading(false);
    }
  };

  const loadWorkspace = async (restaurantId, authClient = getActiveSupabaseClient()) => {
    const [productsRes, salesRes, metricsRes] = await Promise.all([
      authClient.from('products').select('id, name, description, price, is_active, categories(name)').eq('restaurant_id', restaurantId).order('name'),
      authClient.from('sales').select('id, customer_id, payment_method, notes, total_amount, created_at, sale_items(id, quantity, unit_price, line_total, products(name))').eq('restaurant_id', restaurantId).order('created_at', { ascending: false }).limit(250),
      authClient.rpc('get_restaurant_dashboard_metrics', { p_restaurant_id: restaurantId }),
    ]);
    if (authClient !== getActiveSupabaseClient()) return;
    const failure = productsRes.error || salesRes.error || metricsRes.error;
    if (failure) throw failure;
    setWorkspace({
      products: (productsRes.data || []).map((p) => ({ ...p, category: p.categories?.name || 'غير مصنف' })),
      customers: [],
      metrics: metricsRes.data || null,
      sales: (salesRes.data || []).map((s) => ({
        ...s,
        items: (s.sale_items || []).map((i) => ({ ...i, product_name: i.products?.name || 'صنف محذوف' })),
      })),
    });
  };

  const updateDemo = (updater) => setDemoData((previous) => updater(structuredClone(previous)));
  const isDemo = demoEnabled && !isSupabaseConfigured && !session;
  const isPlatform = isDemo ? demoMode === 'platform' : account?.role === 'platform_admin';
  const activeWorkspace = isDemo
    ? (demoData.workspaces[demoData.activeRestaurantId] || { products: [], customers: [], sales: [] })
    : workspace;
  const activeRestaurant = isDemo
    ? demoData.restaurants.find((item) => item.id === demoData.activeRestaurantId)
    : restaurant;

  const stats = useMemo(() => {
    const sales = activeWorkspace.sales || [];
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Amman' });
    const todaySales = sales.filter((sale) => new Date(sale.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Amman' }) === today);
    const revenueToday = todaySales.reduce((sum, sale) => sum + Number(sale.total_amount), 0);
    const revenueAll = sales.reduce((sum, sale) => sum + Number(sale.total_amount), 0);
    const soldUnits = sales.reduce((sum, sale) => sum + (sale.items || []).reduce((a, item) => a + Number(item.quantity), 0), 0);
    const todayCustomers = new Set(todaySales.map((sale) => sale.customer_id || ('guest:' + sale.id))).size;
    const activeProducts = (activeWorkspace.products || []).filter((p) => p.is_active !== false).length;
    const remote = activeWorkspace.metrics || {};
    return {
      revenueToday: Number(remote.today_revenue ?? revenueToday),
      revenueAll: Number(remote.total_revenue ?? revenueAll),
      todayCount: Number(remote.today_sales ?? todaySales.length),
      todayCustomers: Number(remote.today_customers ?? todayCustomers),
      totalCount: Number(remote.total_sales ?? sales.length),
      soldUnits: Number(remote.sold_units ?? soldUnits),
      average: Number(remote.average_ticket ?? (sales.length ? revenueAll / sales.length : 0)),
      activeProducts: Number(remote.active_products ?? activeProducts),
      salesByDay: remote.sales_last_7_days || [],
    };
  }, [activeWorkspace]);

  const filteredSales = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return activeWorkspace.sales || [];
    return (activeWorkspace.sales || []).filter((sale) =>
      String(sale.id).toLowerCase().includes(term) ||
      (sale.items || []).some((item) => (item.product_name || '').toLowerCase().includes(term))
    );
  }, [activeWorkspace.sales, query]);

  const notify = (message) => { setNotice(message); window.setTimeout(() => setNotice(''), 3200); };

  const handleLogin = async (event) => {
    event.preventDefault();
    setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim();
    try {
      const selected = await activateSupabaseAccount(email);
      setAuthStorageKey(selected.storageKey);
      const { data, error: loginError } = await selected.client.auth.signInWithPassword({
        email,
        password: String(form.get('password')),
      });
      if (loginError) {
        setError('تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.');
      } else {
        setSession(data.session);
        try {
          await loadAccount(data.session, selected.client);
          const entry = { email: data.session.user.email, portal: portalRef.current };
          setRememberedAccounts((current) => [entry, ...current.filter((item) => item.email.toLowerCase() !== entry.email.toLowerCase())].slice(0, 8));
          setLoginEmail(entry.email);
        } catch {
          // loadAccount displays the detailed role/workspace error and signs out locally if required.
        }
      }
    } catch (loginFlowError) {
      setError(loginFlowError.message || 'تعذر استعادة الحساب المحفوظ.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (emailValue) => {
    const email = String(emailValue || '').trim().toLowerCase();
    if (!email) {
      setError('أدخل البريد الإلكتروني أولاً.');
      return false;
    }
    setBusy(true); setError('');
    try {
      const selected = await activateSupabaseAccount(email);
      setAuthStorageKey(selected.storageKey);
      const { error: resetError } = await selected.client.auth.resetPasswordForEmail(email, {
        redirectTo: 'https://mrtzttes001-creator.github.io/Nabdjo/?portal=platform&auth=recovery',
      });
      if (resetError) throw resetError;
      setLoginEmail(email);
      return true;
    } catch (resetError) {
      setError(authErrorMessage(resetError, 'تعذر إرسال رسالة استعادة كلمة المرور.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordRecovery = async (newPassword) => {
    setBusy(true); setError('');
    try {
      const authClient = getActiveSupabaseClient();
      const { error: updateError } = await authClient.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      return true;
    } catch (updateError) {
      setError(updateError.message || 'تعذر تحديث كلمة المرور.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const finishPasswordRecovery = async () => {
    const recoveredEmail = session?.user?.email || loginEmail;
    const authClient = getActiveSupabaseClient();
    const { error: signOutError } = await authClient.auth.signOut({ scope: 'local' });
    if (signOutError) {
      setError('تم تحديث كلمة المرور، لكن تعذر إنهاء جلسة الاستعادة. سجّل الخروج يدوياً قبل الدخول من جديد.');
      return;
    }
    setSession(null);
    setAccount(null);
    setRestaurant(null);
    setWorkspace({ products: [], customers: [], sales: [], metrics: null });
    setRecoveryMode(false);
    portalRef.current = 'platform';
    setPortal('platform');
    setLoginEmail(recoveredEmail);
    setError('');
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('auth');
    nextUrl.searchParams.set('portal', 'platform');
    nextUrl.hash = '';
    window.history.replaceState({}, '', nextUrl);
  };

  const handleRestaurantRegistration = async (values) => {
    setBusy(true); setError('');
    try {
      const selected = await activateSupabaseAccount(values.email);
      setAuthStorageKey(selected.storageKey);
      const { data, error: signupError } = await selected.client.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: { full_name: values.ownerName },
          emailRedirectTo: 'https://mrtzttes001-creator.github.io/Nabdjo/?portal=restaurant',
        },
      });
      if (signupError) throw signupError;
      if (!data.user?.id) throw new Error('لم يتم إنشاء حساب البريد الإلكتروني. حاول مرة أخرى.');

      let registeredUser = data.user;
      let registrationSession = data.session;
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const { data: existingLogin, error: existingLoginError } = await selected.client.auth.signInWithPassword({
          email: values.email,
          password: values.password,
        });
        if (existingLoginError || !existingLogin.user) {
          throw new Error('هذا البريد مسجل مسبقاً. أكّد البريد أولاً، ثم سجّل الدخول وأعد إرسال طلب المطعم.');
        }
        registeredUser = existingLogin.user;
        registrationSession = existingLogin.session;
      }

      const payload = new FormData();
      payload.append('owner_user_id', registeredUser.id);
      payload.append('owner_name', values.ownerName);
      payload.append('email', values.email);
      payload.append('owner_phone', values.ownerPhone);
      payload.append('restaurant_name', values.restaurantName);
      payload.append('restaurant_type', values.restaurantType);
      payload.append('governorate', values.governorate);
      payload.append('logo', values.logo);
      payload.append('website', values.website || '');

      const { data: application, error: applicationError } = await selected.client.functions.invoke(
        'submit-restaurant-application', { body: payload },
      );
      if (applicationError) {
        let message = applicationError.message || 'تعذر إرسال طلب المطعم.';
        const response = applicationError.context;
        if (response && typeof response.clone === 'function') {
          try {
            const payload = await response.clone().json();
            if (typeof payload?.error === 'string' && payload.error.trim()) message = payload.error;
          } catch { /* Preserve the original message. */ }
        }
        throw new Error(message);
      }
      if (!application?.success) throw new Error(application?.error || 'تعذر حفظ طلب المطعم.');

      setLoginEmail(values.email);
      if (registrationSession) {
        setSession(registrationSession);
        try { await loadAccount(registrationSession, selected.client); }
        catch { /* The pending state or detailed recovery screen is handled by loadAccount. */ }
      }
      return values.email;
    } catch (registrationError) {
      setError(authErrorMessage(registrationError, 'تعذر إرسال طلب التسجيل.'));
      throw registrationError;
    } finally {
      setBusy(false);
    }
  };

  const handleResendConfirmation = async (email) => {
    setBusy(true); setError('');
    try {
      const selected = await activateSupabaseAccount(email);
      setAuthStorageKey(selected.storageKey);
      const { error: resendError } = await selected.client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: 'https://mrtzttes001-creator.github.io/Nabdjo/?portal=restaurant' },
      });
      if (resendError) throw resendError;
      notify('أعدنا إرسال رسالة التحقق. افحص الوارد والبريد غير المرغوب فيه.');
      return true;
    } catch (resendError) {
      setError(authErrorMessage(resendError, 'تعذر إعادة إرسال رسالة التحقق.'));
      return false;
    } finally { setBusy(false); }
  };

  const handleReviewApplication = async (application, decision) => {
    if (decision === 'approve' && !application.email_verified_at) {
      setError('لا يمكن اعتماد طلب قبل تأكيد ملكية البريد الإلكتروني.');
      return;
    }
    const promptText = decision === 'approve'
      ? 'اعتماد هذا المطعم وإنشاء مساحة عمل له؟'
      : 'رفض طلب انضمام هذا المطعم؟';
    if (!window.confirm(promptText)) return;
    setBusy(true); setError('');
    try {
      await invokeRestaurantAdmin({
        action: 'review_application',
        application_id: application.id,
        decision,
        review_note: decision === 'reject' ? 'يرجى التواصل مع إدارة المنصة لمزيد من التفاصيل.' : '',
      });
      await loadRegistrationApplications();
      if (decision === 'approve') {
        await loadManagedRestaurants();
        try { await loadPlatformMetrics(); } catch (metricsError) { setPlatformMetricsError(metricsError.message || 'تعذر تحديث المؤشرات'); }
        notify('تم اعتماد المطعم وإنشاء حسابه وربطه بمساحة عمل مستقلة.');
      } else {
        notify('تم رفض طلب الانضمام. لم يتم إنشاء مطعم أو مساحة عمل.');
      }
    } catch (reviewError) {
      setError(reviewError.message || 'تعذر تنفيذ قرار المراجعة.');
    } finally { setBusy(false); }
  };

  const clearActiveAccount = () => {
    setSession(null); setAccount(null); setRestaurant(null);
    setWorkspace({ products: [], customers: [], sales: [], metrics: null });
    setView('platform'); setDemoMode('platform'); setError(''); setQuery(''); setRegistrationInfo(null);
    setModal(''); setMobileNav(false);
  };

  const handleLogout = async () => {
    if (isSupabaseConfigured && session) {
      const { error: logoutError } = await getActiveSupabaseClient().auth.signOut({ scope: 'local' });
      if (logoutError) { setError('تعذر إنهاء جلسة هذا الجهاز: ' + logoutError.message); return; }
    }
    const loginClient = activateLoginSupabaseClient();
    setAuthStorageKey(loginClient.storageKey);
    clearActiveAccount();
    setLoginEmail('');
  };

  const handleSwitchAccount = async () => {
    // Preserve the current account's refresh-token session; only change the active browser client.
    const loginClient = activateLoginSupabaseClient();
    setAuthStorageKey(loginClient.storageKey);
    clearActiveAccount();
    setLoginEmail('');
    setError('');
  };

  const handleSelectRememberedAccount = async (item) => {
    setBusy(true);
    setError('');
    changePortal(item.portal);
    setLoginEmail(item.email);
    try {
      const selected = await activateSupabaseAccount(item.email);
      setAuthStorageKey(selected.storageKey);
      const { data, error: sessionError } = await selected.client.auth.getSession();
      if (sessionError) throw sessionError;
      if (data.session) {
        setSession(data.session);
        await loadAccount(data.session, selected.client);
      } else {
        clearActiveAccount();
        setLoginEmail(item.email);
        setError('الحساب محفوظ، لكن جلسة الدخول انتهت. أدخل كلمة المرور مرة واحدة لتجديد حفظه على هذا الجهاز.');
      }
    } catch (selectionError) {
      setSession(null);
      setAccount(null);
      setRestaurant(null);
      setError(selectionError.message || 'تعذر فتح جلسة الحساب المحفوظ.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgetAccount = async (email) => {
    try {
      await forgetSupabaseAccount(email);
      setRememberedAccounts((items) => items.filter((item) => item.email.toLowerCase() !== email.toLowerCase()));
      notify('تمت إزالة جلسة هذا الحساب من هذا الجهاز.');
    } catch (forgetError) {
      setError(forgetError.message || 'تعذر إزالة الحساب المحفوظ.');
    }
  };

  const createRestaurant = async (values) => {
    setBusy(true); setError('');
    if (isDemo) {
      updateDemo((data) => {
        const id = 'demo-r' + (Date.now());
        data.restaurants.unshift({ id, name: values.restaurantName, type: values.restaurantType, owner_name: values.ownerName, owner_email: values.ownerEmail, code: 'NBJ-' + String(Date.now()).slice(-4), status: 'active', created_at: new Date().toISOString() });
        data.workspaces[id] = { products: [], customers: [], sales: [] };
        return data;
      });
      notify('تم إنشاء المطعم في وضع العرض التجريبي.');
      setModal('');
    } else {
      const { error: invokeError } = await supabase.functions.invoke('create-restaurant-account', {
        body: {
          restaurant_name: values.restaurantName,
          restaurant_type: values.restaurantType,
          owner_name: values.ownerName,
          owner_email: values.ownerEmail,
          owner_password: values.ownerPassword,
        },
      });
      if (invokeError) {
        let message = invokeError.message || 'تعذر إنشاء حساب المطعم';
        const response = invokeError.context;
        if (response && typeof response.clone === 'function') {
          try {
            const payload = await response.clone().json();
            if (typeof payload?.error === 'string' && payload.error.trim()) message = payload.error;
            else if (typeof payload?.message === 'string' && payload.message.trim()) message = payload.message;
            message += ` (HTTP ${response.status})`;
          } catch {
            // Keep the original Supabase error when the response is not JSON.
          }
        }
        setError(message);
      } else {
        try {
          await loadManagedRestaurants();
          try { await loadPlatformMetrics(); } catch (metricsError) { setPlatformMetricsError(metricsError.message || 'تعذر تحديث مؤشرات المنصة'); }
          setModal(''); notify('تم إنشاء حساب المطعم بنجاح.');
        } catch (reloadError) {
          setError('تم إنشاء الحساب، لكن تعذر تحديث قائمة المطاعم: ' + reloadError.message);
        }
      }
    }
    setBusy(false);
  };

  const addProduct = async (values) => {
    setBusy(true); setError('');
    let operationError = null;
    if (isDemo) {
      updateDemo((data) => {
        data.workspaces[data.activeRestaurantId].products.unshift({
          id: 'p' + Date.now(), name: values.name, category: values.category || 'غير مصنف', price: Number(values.price), is_active: true,
        });
        return data;
      });
    } else {
      let categoryId = null;
      if (values.category.trim()) {
        const { data: category, error: categoryError } = await supabase.from('categories')
          .upsert({ restaurant_id: restaurant.id, name: values.category.trim() }, { onConflict: 'restaurant_id,name' })
          .select('id').single();
        if (categoryError) { setError(categoryError.message); setBusy(false); return; }
        categoryId = category.id;
      }
      const { error: insertError } = await supabase.from('products').insert({
        restaurant_id: restaurant.id, name: values.name, price: Number(values.price), category_id: categoryId,
      });
      if (insertError) { operationError = insertError; setError(insertError.message); }
      else { try { await loadWorkspace(restaurant.id); } catch (err) { operationError = err; setError(err.message); } }
    }
    setBusy(false);
    if (!operationError) { setModal(''); notify('تمت إضافة الصنف.'); }
  };

  const addSale = async (values) => {
    setBusy(true); setError('');
    let operationError = null;
    const product = activeWorkspace.products.find((item) => item.id === values.productId);
    if (!product) { setError('اختر صنفاً صالحاً أولاً.'); setBusy(false); return; }
    if (isDemo) {
      const quantity = Number(values.quantity);
      const item = { product_id: product.id, product_name: product.name, quantity, unit_price: Number(product.price), line_total: quantity * Number(product.price) };
      updateDemo((data) => {
        data.workspaces[data.activeRestaurantId].sales.unshift({
          id: 's' + Date.now(), customer_id: null,
          payment_method: values.paymentMethod, notes: values.notes, total_amount: item.line_total,
          created_at: new Date().toISOString(), items: [item],
        });
        return data;
      });
    } else {
      const { error: saleError } = await supabase.rpc('create_sale', {
        p_restaurant_id: restaurant.id,
        p_customer_id: null,
        p_payment_method: values.paymentMethod,
        p_notes: values.notes || null,
        p_items: [{ product_id: product.id, quantity: Number(values.quantity) }],
      });
      if (saleError) { operationError = saleError; setError(saleError.message); }
      else { try { await loadWorkspace(restaurant.id); } catch (err) { operationError = err; setError(err.message); } }
    }
    setBusy(false);
    if (!operationError) { setModal(''); notify('تم تسجيل البيع وحفظه تلقائياً في قاعدة بيانات المطعم.'); }
  };

  const refreshRestaurants = async () => {
    if (isDemo) return;
    try {
      await loadManagedRestaurants();
      await loadRegistrationApplications();
      try { await loadPlatformMetrics(); setPlatformMetricsError(''); }
      catch (metricsError) { setPlatformMetricsError(metricsError.message || 'تعذر تحديث مؤشرات المنصة'); }
    } catch (refreshError) {
      setError(refreshError.message || 'تعذر تحديث قائمة المطاعم');
    }
  };

  const updateRestaurant = async (values) => {
    setBusy(true); setError('');
    try {
      if (isDemo) {
        updateDemo((data) => {
          const target = data.restaurants.find((item) => item.id === values.restaurantId);
          if (target) {
            target.name = values.restaurantName;
            target.type = values.restaurantType;
            target.owner_name = values.ownerName;
          }
          return data;
        });
      } else {
        await invokeRestaurantAdmin({
          action: 'update',
          restaurant_id: values.restaurantId,
          manager_user_id: values.managerUserId,
          restaurant_name: values.restaurantName,
          restaurant_type: values.restaurantType,
          owner_name: values.ownerName,
        });
        await loadManagedRestaurants();
      }
      setModal(''); setSelectedRestaurant(null);
      notify('تم حفظ تعديلات المطعم وصاحب الحساب.');
    } catch (updateError) {
      setError(updateError.message || 'تعذر تعديل بيانات المطعم');
    } finally { setBusy(false); }
  };

  const resetRestaurantPassword = async (values) => {
    setBusy(true); setError('');
    try {
      if (isDemo) throw new Error('إعادة تعيين كلمة المرور متاحة للحسابات الحقيقية فقط.');
      await invokeRestaurantAdmin({
        action: 'reset_password',
        restaurant_id: values.restaurantId,
        manager_user_id: values.managerUserId,
        new_password: values.password,
      });
      setModal(''); setSelectedRestaurant(null);
      notify('تمت إعادة تعيين كلمة مرور مدير المطعم.');
    } catch (resetError) {
      setError(resetError.message || 'تعذر إعادة تعيين كلمة المرور');
    } finally { setBusy(false); }
  };

  const changeRestaurantStatus = async (item) => {
    if (isDemo) {
      updateDemo((data) => {
        const target = data.restaurants.find((r) => r.id === item.id);
        if (target) target.status = target.status === 'active' ? 'paused' : 'active';
        return data;
      });
      return;
    }
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    const { error: updateError } = await supabase.from('restaurants').update({ status: nextStatus }).eq('id', item.id);
    if (updateError) setError(updateError.message);
    else refreshRestaurants();
  };

  const exportCsv = () => {
    const rows = [['رقم العملية', 'الإجمالي بالدينار', 'طريقة الدفع', 'التاريخ والوقت بتوقيت الأردن']];
    (activeWorkspace.sales || []).forEach((sale) => rows.push([
      sale.id, sale.total_amount, sale.payment_method === 'card' ? 'بطاقة' : sale.payment_method === 'other' ? 'أخرى' : 'نقداً', dateTime(sale.created_at),
    ]));
    const csv = '\uFEFF' + rows.map((row) => row.map((cell) => '"' + String(cell ?? '').replaceAll('"', '""') + '"').join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nabdjo-sales.csv'; link.click(); URL.revokeObjectURL(url);
  };

  if (loading) return <div className="screen-center"><div className="loader" /><p>جارٍ تجهيز مساحة العمل…</p></div>;

  if (!isSupabaseConfigured && !demoEnabled) {
    return <SetupRequiredScreen portal={portal} onPortalChange={changePortal} />;
  }
  if (recoveryMode && session) {
    return <PasswordRecoveryScreen
      email={session.user.email || loginEmail}
      busy={busy}
      error={error}
      onSubmit={handlePasswordRecovery}
      onFinish={finishPasswordRecovery}
    />;
  }
  if (isSupabaseConfigured && !session && !account) {
    return <LoginScreen
      portal={portal} onPortalChange={changePortal} onSubmit={handleLogin}
      busy={busy} error={error} email={loginEmail} onEmailChange={setLoginEmail}
      onRegister={handleRestaurantRegistration} onResendConfirmation={handleResendConfirmation}
      onForgotPassword={handleForgotPassword}
    />;
  }
  if (isSupabaseConfigured && session && account?.role === 'restaurant_manager' && registrationInfo && ['awaiting_email','pending_review','rejected','approved'].includes(registrationInfo.status)) {
    return <RestaurantApplicationStatusScreen
      info={registrationInfo}
      onRefresh={() => loadAccount(session, getActiveSupabaseClient()).catch((err) => setError(err.message || 'تعذر تحديث الطلب'))}
      onResendConfirmation={() => handleResendConfirmation(registrationInfo.email)}
      onLogout={handleLogout}
    />;
  }
  if (isSupabaseConfigured && session && !account && loading) return <div className="screen-center"><div className="loader" /><p>جارٍ تحميل الحساب…</p></div>;
  if (isSupabaseConfigured && session && !account && !loading) return <SessionRecoveryScreen
    error={error} onRetry={() => loadAccount(session, getActiveSupabaseClient()).catch((err) => setError(err.message || 'تعذر تحميل الحساب'))}
    onSwitch={handleSwitchAccount}
  />;

  const nav = isPlatform ? navPlatform : navManager;
  const pageTitle = (navManager.concat(navPlatform).find((item) => item.id === view) || {}).label || 'نظرة عامة';
  const dataForDashboard = activeWorkspace;
  const noRestaurant = !isPlatform && !activeRestaurant;

  return (
    <div className="app-shell">
      <aside className={'sidebar ' + (mobileNav ? 'sidebar-open' : '')}>
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.5} /></div>
          <div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div>
          <button className="icon-button sidebar-close" onClick={() => setMobileNav(false)} aria-label="إغلاق القائمة"><X size={18} /></button>
        </div>
        <div className="workspace-tag"><span className="status-dot" />{isPlatform ? 'إدارة المنصة' : (activeRestaurant?.name || 'مساحة المطعم')}</div>
        <div className="nav-caption">القائمة الرئيسية</div>
        <nav className="side-nav">
          {nav.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={'nav-item ' + (view === item.id ? 'active' : '')} onClick={() => { setView(item.id); setMobileNav(false); }}>
              <Icon size={18} /><span>{item.label}</span>{view === item.id && <span className="nav-active-dot" />}
            </button>;
          })}
        </nav>
        {!isPlatform && <div className="sidebar-tip"><div className="tip-icon"><Zap size={17} /></div><strong>قرار أفضل يبدأ ببيانات أوضح</strong><p>تابع مبيعاتك وأداء أصنافك من مكان واحد.</p></div>}
        
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="فتح القائمة"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Nabdjo</span><ChevronLeft size={14} /><strong>{pageTitle}</strong></div>
          <div className="topbar-actions">
            {isDemo && <span className="demo-pill"><span /> وضع تجريبي</span>}
            {!isDemo && <span className="autosave-pill"><Check size={13} />حفظ تلقائي</span>}
            <div className="date-chip"><CalendarDays size={15} /><span>{todayLabel}</span></div>
            <button className="icon-button notification-button" aria-label="التنبيهات"><Bell size={18} /><i /></button>
            {isDemo && <div className="mode-switch">
              <button className={demoMode === 'platform' ? 'selected' : ''} onClick={() => { setDemoMode('platform'); setView('platform'); }}>المنصة</button>
              <button className={demoMode === 'restaurant' ? 'selected' : ''} onClick={() => { setDemoMode('restaurant'); setView('overview'); }}>مطعم</button>
            </div>}
          </div>
        </header>

        {error && <div className="inline-alert"><ShieldCheck size={17} /><span>{error}</span><button onClick={() => setError('')}><X size={15} /></button></div>}
        {notice && <div className="toast"><Check size={17} />{notice}</div>}

        {isPlatform && <PlatformPage
          view={view} restaurants={isDemo ? demoData.restaurants : restaurants}
          metrics={platformMetrics} metricsError={platformMetricsError}
          applications={applications} onReviewApplication={handleReviewApplication}
          busy={busy} isDemo={isDemo} onCreate={() => { setError(''); setModal('restaurant'); }}
          account={account} rememberedAccounts={rememberedAccounts}
          onSelectAccount={handleSelectRememberedAccount} onForgetAccount={handleForgetAccount}
          onSwitchAccount={handleSwitchAccount} onLogout={handleLogout}
          onToggle={changeRestaurantStatus} onRefresh={refreshRestaurants}
          onEdit={(item) => { setSelectedRestaurant(item); setModal('edit-restaurant'); }}
          onResetPassword={(item) => { setSelectedRestaurant(item); setModal('reset-restaurant-password'); }}
        />}
        {!isPlatform && !noRestaurant && <RestaurantPage
          view={view} restaurant={activeRestaurant} workspace={dataForDashboard} stats={stats}
          sales={filteredSales} query={query} setQuery={setQuery}
          onAdd={(type) => { setError(''); setModal(type); }}
          onExport={exportCsv} onRefresh={() => isDemo ? null : loadWorkspace(restaurant.id)}
          account={account} rememberedAccounts={rememberedAccounts}
          onSelectAccount={handleSelectRememberedAccount} onForgetAccount={handleForgetAccount}
          onSwitchAccount={handleSwitchAccount} onLogout={handleLogout}
        />}
      </main>

      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="إغلاق القائمة" />}
      {modal && <Modal
        title={modal === 'restaurant' ? 'إضافة مطعم جديد' : modal === 'product' ? 'إضافة صنف جديد' : modal === 'sale' ? 'تسجيل عملية بيع' : modal === 'edit-restaurant' ? 'تعديل بيانات المطعم' : 'إعادة تعيين كلمة المرور'}
        onClose={() => { setModal(''); setSelectedRestaurant(null); }}
      >
        {modal === 'restaurant' && <RestaurantForm busy={busy} onSubmit={createRestaurant} />}
        {modal === 'product' && <ProductForm busy={busy} onSubmit={addProduct} />}
        {modal === 'sale' && <SaleForm busy={busy} products={activeWorkspace.products} onSubmit={addSale} />}
        {modal === 'edit-restaurant' && selectedRestaurant && <EditRestaurantForm restaurant={selectedRestaurant} busy={busy} onSubmit={updateRestaurant} />}
        {modal === 'reset-restaurant-password' && selectedRestaurant && <ResetRestaurantPasswordForm restaurant={selectedRestaurant} busy={busy} onSubmit={resetRestaurantPassword} />}
      </Modal>}
    </div>
  );
}

function PlatformActivity({ metrics }) {
  const days = metrics.sales_last_7_days || [];
  const activities = metrics.recent_activity || [];
  const maxRevenue = Math.max(1, ...days.map((day) => Number(day.revenue || 0)));
  return <section className="platform-activity-grid">
    <div className="panel platform-chart-panel">
      <div className="panel-header">
        <div><h2>أداء المبيعات خلال آخر 7 أيام</h2><p>قيمة المبيعات اليومية من جميع المطاعم.</p></div>
        <span className="soft-tag"><Activity size={13} />تحديث كل 30 ثانية</span>
      </div>
      <div className="platform-chart-bars">
        {days.map((day) => <div className="platform-chart-column" key={day.day}>
          <strong>{money(day.revenue).replace(' د.أ', '')}</strong>
          <div className="platform-chart-track"><i style={{ height: (Number(day.revenue || 0) / maxRevenue * 100) + '%' }} /></div>
          <span>{dateLabel(day.day + 'T12:00:00+03:00')}</span>
        </div>)}
      </div>
    </div>
    <div className="panel platform-live-panel">
      <div className="panel-header"><div><h2>آخر النشاطات</h2><p>عمليات حديثة دون أسماء العملاء.</p></div><span className="count-pill">{activities.length} عمليات</span></div>
      {activities.length ? <div className="platform-live-list">{activities.map((activity) => <div className="platform-live-row" key={activity.sale_id + activity.created_at}>
        <div><strong>{activity.restaurant_name}</strong><span>عملية #{activity.sale_id} · {dateTime(activity.created_at)}</span></div>
        <b>{money(activity.total_amount)}</b>
      </div>)}</div> : <EmptyState title="لا توجد حركة حتى الآن" text="ستظهر المبيعات الجديدة هنا تلقائياً." />}
    </div>
  </section>;
}

function SessionRecoveryScreen({ error, onRetry, onSwitch }) {
  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card">
      <div className="login-icon"><RefreshCw size={24} /></div>
      <p className="eyebrow">تم الاحتفاظ بجلسة الدخول</p>
      <h1>تعذر تحميل مساحة العمل</h1>
      <p className="muted">{error || 'حدث انقطاع مؤقت أثناء تحميل البيانات. لم يتم تسجيل خروجك.'}</p>
      <div className="form-stack">
        <button className="primary-button full-button" onClick={onRetry}><RefreshCw size={16} />إعادة المحاولة</button>
        <button className="secondary-button full-button" onClick={onSwitch}><ArrowLeftRight size={16} />تبديل الحساب</button>
      </div>
    </div>
    <div className="login-bottom">Nabdjo · الجلسة محفوظة حتى اختيار تسجيل الخروج</div>
  </div>;
}

function PortalSwitch({ portal, onChange }) {
  return <div className="portal-switch" role="group" aria-label="اختيار بوابة الدخول">
    <button type="button" className={portal === 'platform' ? 'selected' : ''} onClick={() => onChange('platform')}>
      <ShieldCheck size={16} /><span>إدارة المنصة</span>
    </button>
    <button type="button" className={portal === 'restaurant' ? 'selected' : ''} onClick={() => onChange('restaurant')}>
      <Store size={16} /><span>إدارة المطعم</span>
    </button>
  </div>;
}

function LoginScreen({ portal, onPortalChange, onSubmit, busy, error, email, onEmailChange, onRegister, onResendConfirmation, onForgotPassword }) {
  const isPlatformPortal = portal === 'platform';
  const [showRegistration, setShowRegistration] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [resendNotice, setResendNotice] = useState('');
  const [resetEmail, setResetEmail] = useState(email || '');

  const submitRegistration = async (values) => {
    try {
      const sentTo = await onRegister(values);
      setSubmittedEmail(sentTo);
    } catch {
      // The parent stores the detailed server validation message.
    }
  };


  if (showForgotPassword) return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card">
      <div className="login-icon">{resetEmailSent ? <MailCheck size={24} /> : <KeyRound size={24} />}</div>
      <p className="eyebrow">استعادة الوصول إلى الحساب</p>
      <h1>{resetEmailSent ? 'تحقق من بريدك الإلكتروني' : 'نسيت كلمة المرور؟'}</h1>
      {resetEmailSent ? <>
        <p className="muted">إذا كان هذا البريد مسجلاً، فستصلك رسالة تحتوي رابطاً آمناً لإعادة تعيين كلمة المرور.</p>
        <div className="verification-email" dir="ltr">{resetEmail}</div>
        <div className="settings-hint">افتح الرسالة من الجهاز نفسه واضغط الرابط. ستعود إلى Nabdjo لتعيين كلمة مرور جديدة.</div>
        <button className="primary-button full-button" type="button" onClick={() => { setShowForgotPassword(false); setResetEmailSent(false); }}>العودة إلى تسجيل الدخول</button>
      </> : <>
        <p className="muted">أدخل بريد حساب مدير المنصة. سنرسل رابط استعادة إلى البريد دون كشف ما إذا كان الحساب مسجلاً أم لا.</p>
        <form className="form-stack" onSubmit={async (event) => {
          event.preventDefault();
          const sent = await onForgotPassword(resetEmail);
          if (sent) setResetEmailSent(true);
        }}>
          <label>البريد الإلكتروني<input type="email" required autoComplete="email" dir="ltr" value={resetEmail} onChange={(event) => setResetEmail(event.target.value)} placeholder="name@example.com" /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط الاستعادة'}<ArrowLeft size={17} /></button>
        </form>
        <button className="text-link registration-back" type="button" onClick={() => setShowForgotPassword(false)}>العودة إلى تسجيل الدخول</button>
      </>}
    </div>
    <div className="login-bottom">Nabdjo · استعادة كلمة المرور عبر البريد الإلكتروني</div>
  </div>;

  if (submittedEmail) return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card registration-success">
      <div className="login-icon"><MailCheck size={25} /></div>
      <p className="eyebrow">الخطوة الأولى اكتملت</p>
      <h1>تحقق من بريدك الإلكتروني</h1>
      <p className="muted">أرسلنا رابط تأكيد إلى البريد التالي. افتح الرسالة واضغط رابط التحقق لإثبات ملكية البريد الإلكتروني.</p>
      <div className="verification-email" dir="ltr">{submittedEmail}</div>
      <div className="settings-hint">بعد تأكيد البريد، يصبح الطلب جاهزاً لمراجعة مدير المنصة. لن يتم تفعيل المطعم أو فتح لوحة الإدارة قبل موافقة المدير.</div>
      {resendNotice && <div className="settings-hint">{resendNotice}</div>}
      <button className="primary-button full-button" type="button" disabled={busy} onClick={async () => { const sent = await onResendConfirmation(submittedEmail); setResendNotice(sent ? 'تم إرسال رسالة تحقق جديدة إلى بريدك.' : 'تعذر الإرسال. تحقق من الرسالة الظاهرة ثم حاول مجدداً.'); }}>{busy ? 'جارٍ الإرسال…' : 'إعادة إرسال رسالة التحقق'}<MailCheck size={17} /></button>
      <button className="secondary-button full-button" type="button" onClick={() => { setSubmittedEmail(''); setShowRegistration(false); setResendNotice(''); }}>العودة إلى تسجيل الدخول</button>
    </div>
    <div className="login-bottom">Nabdjo · تحقق البريد وموافقة الإدارة قبل التفعيل</div>
  </div>;

  if (showRegistration && !isPlatformPortal) return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card registration-card">
      <div className="login-icon"><Store size={24} /></div>
      <p className="eyebrow">طلب انضمام مطعم جديد</p>
      <h1>أنشئ طلب حساب مطعم</h1>
      <p className="muted">أدخل بيانات المطعم وصاحبه. يجب تأكيد البريد الإلكتروني، ثم اعتماد الطلب من مدير المنصة قبل تفعيل الحساب.</p>
      <RestaurantRegistrationForm busy={busy} error={error} onSubmit={submitRegistration} />
      <button type="button" className="text-link registration-back" onClick={() => setShowRegistration(false)}>لديك حساب بالفعل؟ تسجيل الدخول</button>
    </div>
    <div className="login-bottom">Nabdjo · التسجيل متاح لأصحاب المطاعم</div>
  </div>;

  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card">
      <div className="login-icon">{isPlatformPortal ? <ShieldCheck size={24} /> : <Store size={24} />}</div>
      <p className="eyebrow">بوابة دخول مستقلة</p>
      <h1>{isPlatformPortal ? 'إدارة منصة Nabdjo' : 'مساحة إدارة المطعم'}</h1>
      <p className="muted">{isPlatformPortal ? 'دخول مدير المنصة لإدارة حسابات المطاعم وحالاتها.' : 'دخول إدارة المطعم لمتابعة المبيعات والعملاء والأصناف.'}</p>
      <PortalSwitch portal={portal} onChange={onPortalChange} />
      <form onSubmit={onSubmit} className="form-stack">
        <label>البريد الإلكتروني<input name="email" type="email" required autoComplete="username" placeholder="name@example.com" value={email || ''} onChange={(event) => onEmailChange(event.target.value)} /></label>
        <label>كلمة المرور<input name="password" type="password" required autoComplete="current-password" placeholder="أدخل كلمة المرور" /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ التحقق…' : 'تسجيل الدخول'}<ArrowLeft size={17} /></button>
      </form>
      <button type="button" className="text-link forgot-password-link" onClick={() => { setResetEmail(email || ''); setShowForgotPassword(true); setResetEmailSent(false); }}>نسيت كلمة المرور؟</button>
      {!isPlatformPortal && <button className="secondary-button full-button register-entry-button" type="button" onClick={() => setShowRegistration(true)}>تسجيل مطعم جديد <Plus size={16} /></button>}
      <div className="login-foot"><ShieldCheck size={15} /> تسجيل المطاعم يتطلب تأكيد البريد الإلكتروني وموافقة مدير المنصة قبل إنشاء مساحة العمل.</div>
    </div>
    <div className="login-bottom">Nabdjo · Restaurant Management Platform</div>
  </div>;
}

function PasswordRecoveryScreen({ email, busy, error, onSubmit, onFinish }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState('');
  const [updated, setUpdated] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (password.length < 12 || password.length > 128) {
      setValidationError('كلمة المرور يجب أن تكون بين 12 و128 حرفاً.');
      return;
    }
    if (password !== confirmPassword) {
      setValidationError('تأكيد كلمة المرور غير مطابق.');
      return;
    }
    setValidationError('');
    const success = await onSubmit(password);
    if (success) setUpdated(true);
  };

  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card">
      <div className="login-icon">{updated ? <BadgeCheck size={24} /> : <KeyRound size={24} />}</div>
      <p className="eyebrow">حماية حساب مدير المنصة</p>
      <h1>{updated ? 'تم تحديث كلمة المرور' : 'تعيين كلمة مرور جديدة'}</h1>
      <p className="muted">{updated ? 'تم حفظ كلمة المرور الجديدة. أنهِ جلسة الاستعادة ثم سجّل الدخول بها.' : 'أدخل كلمة مرور جديدة لحسابك المرتبط بالبريد التالي.'}</p>
      <div className="verification-email" dir="ltr">{email}</div>
      {!updated ? <form className="form-stack recovery-form" onSubmit={submit}>
        <label>كلمة المرور الجديدة<input type="password" value={password} onChange={(event) => { setPassword(event.target.value); setValidationError(''); }} minLength="12" maxLength="128" autoComplete="new-password" required /></label>
        <label>تأكيد كلمة المرور<input type="password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setValidationError(''); }} minLength="12" maxLength="128" autoComplete="new-password" required /></label>
        {(validationError || error) && <div className="form-error" role="alert">{validationError || error}</div>}
        <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ تحديث كلمة المرور…' : 'حفظ كلمة المرور الجديدة'}<KeyRound size={16} /></button>
      </form> : <button className="primary-button full-button" type="button" onClick={onFinish}>العودة إلى دخول مدير المنصة <ArrowLeft size={16} /></button>}
    </div>
    <div className="login-bottom">Nabdjo · لا يمكن تغيير كلمة المرور دون رابط الاستعادة المرسل للبريد</div>
  </div>;
}

function RestaurantRegistrationForm({ busy, error, onSubmit }) {
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [restaurantType, setRestaurantType] = useState('مطعم عام');
  const [governorate, setGovernorate] = useState('عمان');
  const [logo, setLogo] = useState(null);
  const [validationError, setValidationError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    if (password.length < 12 || password.length > 128) { setValidationError('كلمة المرور يجب أن تكون بين 12 و128 حرفاً.'); return; }
    if (password !== confirmPassword) { setValidationError('تأكيد كلمة المرور غير مطابق.'); return; }
    if (!/^[+0-9 ()-]{7,25}$/.test(ownerPhone.trim())) { setValidationError('أدخل رقم هاتف صحيحاً للتواصل.'); return; }
    if (!logo) { setValidationError('أرفق صورة أو شعاراً للمطعم.'); return; }
    setValidationError('');
    const website = String(new FormData(event.currentTarget).get('website') || '');
    onSubmit({ ownerName, ownerPhone: ownerPhone.trim(), email: email.trim().toLowerCase(), password, restaurantName, restaurantType, governorate, logo, website });
  };

  return <form className="form-stack registration-form" onSubmit={submit}>
    <label>اسم صاحب المطعم<input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required minLength="2" maxLength="90" autoComplete="name" placeholder="الاسم الكامل" /></label>
    <label>رقم الهاتف للتواصل<input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} required inputMode="tel" autoComplete="tel" dir="ltr" placeholder="+962 7X XXX XXXX" /></label>
    <label>البريد الإلكتروني<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" dir="ltr" placeholder="name@example.com" /></label>
    <label>كلمة المرور<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength="12" maxLength="128" autoComplete="new-password" /></label>
    <label>تأكيد كلمة المرور<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength="12" maxLength="128" autoComplete="new-password" /></label>
    <div className="registration-fields-divider">بيانات المطعم</div>
    <label>اسم المطعم<input value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} required minLength="2" maxLength="90" placeholder="اسم المطعم كما يظهر للعملاء" /></label>
    <label>نوع المطعم<select value={restaurantType} onChange={(e) => setRestaurantType(e.target.value)} required>
      <option>مطعم عام</option><option>وجبات سريعة</option><option>شاورما</option><option>بيتزا ومخبوزات</option><option>برغر</option><option>دجاج وبروستد</option><option>مقهى</option><option>حلويات</option><option>مأكولات شعبية</option><option>مأكولات صحية</option><option>أخرى</option>
    </select></label>
    <label>المحافظة<select value={governorate} onChange={(e) => setGovernorate(e.target.value)} required>
      <option>عمان</option><option>إربد</option><option>الزرقاء</option><option>البلقاء</option><option>المفرق</option><option>جرش</option><option>عجلون</option><option>مادبا</option><option>الكرك</option><option>الطفيلة</option><option>معان</option><option>العقبة</option>
    </select></label>
    <label className="logo-upload-field"><span>صورة أو شعار المطعم</span><span className="logo-upload-control"><ImagePlus size={18} />{logo ? logo.name : 'اختر صورة للمطعم'}</span><input type="file" accept="image/jpeg,image/png,image/webp" required onChange={(e) => { setLogo(e.target.files?.[0] || null); setValidationError(''); }} /><small>JPG أو PNG أو WEBP · الحد الأقصى 5 ميغابايت</small></label>
    <label className="registration-honeypot" aria-hidden="true">Website<input name="website" tabIndex="-1" autoComplete="off" /></label>
    {(validationError || error) && <div className="form-error" role="alert">{validationError || error}</div>}
    <div className="settings-hint">سنرسل رسالة إلى بريدك الإلكتروني لتأكيد ملكيته. لن يتم إنشاء المطعم أو فتح لوحة الإدارة إلا بعد موافقة مدير المنصة.</div>
    <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ إرسال الطلب…' : 'إرسال طلب التسجيل'}<ArrowLeft size={17} /></button>
  </form>;
}

function RestaurantApplicationStatusScreen({ info, onRefresh, onResendConfirmation, onLogout }) {
  const awaitingEmail = info.status === 'awaiting_email';
  const rejected = info.status === 'rejected';
  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card application-status-card">
      <div className="login-icon">{awaitingEmail ? <MailCheck size={24} /> : rejected ? <ShieldCheck size={24} /> : <Clock3 size={24} />}</div>
      <p className="eyebrow">طلب تسجيل المطعم</p>
      <h1>{awaitingEmail ? 'أكد بريدك الإلكتروني' : rejected ? 'لم تتم الموافقة على الطلب' : 'طلبك قيد المراجعة'}</h1>
      <p className="muted">{awaitingEmail
        ? 'لم يكتمل تأكيد ملكية البريد بعد. افتح رسالة التحقق المرسلة إلى بريدك الإلكتروني ثم أعد فحص حالة الطلب.'
        : rejected
          ? 'لم تتم الموافقة على طلب الانضمام. يمكنك التواصل مع إدارة المنصة لمعرفة التفاصيل.'
          : 'تم التحقق من بريدك الإلكتروني ووصل طلبك إلى مدير المنصة. ستفتح مساحة عمل المطعم بعد اعتماد الطلب.'}</p>
      <div className="application-status-details">
        <div><span>المطعم</span><strong>{info.restaurant_name || '—'}</strong></div>
        <div><span>حالة الطلب</span><strong>{awaitingEmail ? 'بانتظار تأكيد البريد' : rejected ? 'مرفوض' : 'بانتظار موافقة المدير'}</strong></div>
      </div>
      {info.review_note && <div className="settings-hint">{info.review_note}</div>}
      {awaitingEmail && <button className="secondary-button full-button" type="button" onClick={onResendConfirmation}>إعادة إرسال رسالة التحقق <MailCheck size={16} /></button>}
      <button className="primary-button full-button" type="button" onClick={onRefresh}>تحديث حالة الطلب <RefreshCw size={16} /></button>
      <button className="secondary-button full-button" type="button" onClick={onLogout}>تسجيل الخروج <LogOut size={16} /></button>
    </div>
    <div className="login-bottom">Nabdjo · لا يتم تفعيل الحساب قبل مراجعة الطلب</div>
  </div>;
}

function SetupRequiredScreen({ portal, onPortalChange }) {
  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><Activity size={23} /></div><div><strong>Nabdjo</strong><span>إدارة المطاعم بوضوح</span></div></div>
    <div className="login-card">
      <div className="login-icon"><ShieldCheck size={24} /></div>
      <p className="eyebrow">حماية الدخول</p>
      <h1>المنصة قيد الإعداد الآمن</h1>
      <p className="muted">لم يتم ربط خدمة المصادقة وقاعدة البيانات الخاصة بـ Nabdjo بعد. تم إيقاف لوحات العرض التجريبي العامة حتى لا تظهر بيانات توضيحية أو قوائم عملاء في الموقع المنشور.</p>
      <PortalSwitch portal={portal} onChange={onPortalChange} />
      <div className="setup-required-note">تسجيل الدخول غير متاح حتى يكتمل إعداد مشروع Supabase الخاص بـ Nabdjo، ثم إضافة رابط المشروع ومفتاح النشر العام إلى إعدادات الاستضافة.</div>
    </div>
    <div className="login-bottom">Nabdjo · لا يتم عرض بيانات العملاء قبل التحقق من الصلاحية</div>
  </div>;
}

function PlatformPage({ view, restaurants, applications, metrics, metricsError, isDemo, busy, onCreate, onToggle, onRefresh, onEdit, onResetPassword, onReviewApplication, account, rememberedAccounts, onSelectAccount, onForgetAccount, onSwitchAccount, onLogout }) {
  const active = restaurants.filter((item) => item.status === 'active').length;
  const paused = restaurants.length - active;
  const content = view === 'restaurants' ? 'restaurants' : view === 'applications' ? 'applications' : view === 'settings' ? 'settings' : 'platform';
  return <div className="page-wrap">
    <div className="page-heading">
      <div><p className="eyebrow">مركز التحكم المركزي</p><h1>{content === 'restaurants' ? 'إدارة المطاعم' : content === 'applications' ? 'طلبات انضمام المطاعم' : content === 'settings' ? 'إعدادات الحساب' : 'نظرة عامة على المنصة'}</h1><p className="muted">{content === 'restaurants' ? 'إدارة بيانات المطاعم والحسابات المرتبطة بها.' : content === 'applications' ? 'راجع بيانات صاحب المطعم والبريد والهاتف والصورة قبل اعتماد أي مساحة جديدة.' : content === 'settings' ? 'إدارة جلسات الدخول والحسابات المحفوظة على هذا الجهاز.' : 'صورة سريعة عن شبكة المطاعم وإجمالي الحسابات.'}</p></div>
      <div className="heading-actions">{content !== 'settings' && <button className="secondary-button" onClick={onRefresh}><Activity size={16} /> تحديث</button>}{view === 'restaurants' && <span className="soft-tag">إنشاء المطاعم يبدأ بطلب انضمام موثق بالبريد</span>}</div>
    </div>
    {content === 'platform' && <>
      <div className="metric-grid platform-metrics">
        <MetricCard icon={Store} label="المطاعم النشطة" value={active} foot={restaurants.length + ' مطاعم مسجلة'} tone="blue" />
        <MetricCard icon={Users} label="عملاء اليوم" value={Number(metrics?.today_customers || 0)} foot="تُحسب الزيارات دون حفظ الأسماء" tone="green" />
        <MetricCard icon={ReceiptText} label="عمليات البيع اليوم" value={Number(metrics?.today_sales || 0)} foot="من جميع المطاعم" tone="amber" />
        <MetricCard icon={Wallet} label="مبيعات اليوم" value={money(metrics?.today_revenue)} foot="دينار أردني · جميع المطاعم" tone="purple" />
      </div>
      {metricsError && <div className="platform-metrics-error"><ShieldCheck size={15} />{metricsError}</div>}
    </>}
    {content === 'platform' && <>
      <PlatformActivity metrics={metrics || {}} />
      <div className="platform-summary-strip">
        <span>إجمالي المبيعات المسجلة: <strong>{Number(metrics?.total_sales || 0)}</strong></span>
        <span>إجمالي قيمة المبيعات: <strong>{money(metrics?.total_revenue)}</strong></span>
        <span>حسابات موقوفة: <strong>{paused}</strong></span>
      </div>
    </>}
    {content === 'restaurants' && <section className="panel">
      <div className="panel-header"><div><h2>المطاعم المسجلة</h2><p>كل مطعم يمتلك مساحة وبيانات مستقلة.</p></div><span className="count-pill">{restaurants.length} مطاعم</span></div>
      <RestaurantTable restaurants={restaurants} onToggle={onToggle} onEdit={onEdit} onResetPassword={onResetPassword} isDemo={isDemo} />
    </section>}
    {content === 'applications' && <RestaurantApplicationsPanel applications={applications || []} onReview={onReviewApplication} busy={busy} />}
    {content === 'settings' && <AccountSettingsPanel
      account={account} rememberedAccounts={rememberedAccounts}
      onSelectAccount={onSelectAccount} onForgetAccount={onForgetAccount}
      onSwitchAccount={onSwitchAccount} onLogout={onLogout}
    />}
    {content !== 'settings' && <div className="platform-note"><ShieldCheck size={18} /><div><strong>{isDemo ? 'أنت تستعرض بيانات توضيحية' : 'حساب مدير المنصة'}</strong><p>{isDemo ? 'التغييرات هنا تحفظ محلياً على هذا الجهاز فقط، ولا تنشئ حسابات دخول حقيقية.' : 'عمليات إنشاء الحسابات الحقيقية تتم عبر وظيفة خادمية محمية.'}</p></div></div>}
  </div>;
}

function RestaurantPage({ view, restaurant, workspace, stats, sales, query, setQuery, onAdd, onExport, account, rememberedAccounts, onSelectAccount, onForgetAccount, onSwitchAccount, onLogout }) {
  const title = navManager.find((item) => item.id === view)?.label || 'نظرة عامة';
  return <div className="page-wrap">
    {view !== 'overview' && <div className="page-heading">
      <div><p className="eyebrow">{restaurant?.name || 'مساحة المطعم'}</p><h1>{title}</h1><p className="muted">إدارة منظمة تساعدك على متابعة التفاصيل اليومية.</p></div>
      <div className="heading-actions">
        {view === 'reports' && <button className="secondary-button" onClick={onExport}><Download size={16} />تصدير CSV</button>}
      </div>
    </div>}
    {view === 'overview' && <Overview workspace={workspace} stats={stats} onAdd={onAdd} restaurant={restaurant} />}
    {view === 'sales' && <SalesPage sales={sales} query={query} setQuery={setQuery} onAdd={onAdd} />}
    {view === 'products' && <ProductsPage products={workspace.products} onAdd={onAdd} />}
    {view === 'analytics' && <AnalyticsPage workspace={workspace} stats={stats} />}
    {view === 'reports' && <ReportsPage sales={workspace.sales} onExport={onExport} />}
    {view === 'settings' && <SettingsPage
      restaurant={restaurant} account={account} rememberedAccounts={rememberedAccounts}
      onSelectAccount={onSelectAccount} onForgetAccount={onForgetAccount}
      onSwitchAccount={onSwitchAccount} onLogout={onLogout}
    />}
  </div>;
}

function MetricCard({ icon: Icon, label, value, foot, tone = 'blue', trend }) {
  return <div className="metric-card">
    <div className={'metric-icon ' + tone}><Icon size={19} /></div>
    <div className="metric-label">{label}</div>
    <div className="metric-value">{value}</div>
    <div className="metric-foot">{trend && <span className="trend-up"><TrendingUp size={13} />{trend}</span>}{foot}</div>
  </div>;
}

function Overview({ workspace, stats, onAdd, restaurant }) {
  const chart = stats.salesByDay || [];
  const max = Math.max(1, ...chart.map((item) => Number(item.revenue || 0)));
  const best = getBestProducts(workspace.sales || []);
  return <>
    <section className="dashboard-hero">
      <div className="hero-copy">
        <div className="hero-restaurant-identity">
          {restaurant?.logo_url && <img className="hero-restaurant-logo" src={restaurant.logo_url} alt={'شعار ' + restaurant.name} />}
          <p className="hero-eyebrow"><span /> مساحة إدارة المطعم</p>
        </div>
        <h1>مرحباً بك في <strong>لوحة مطعمك</strong></h1>
        <p className="hero-description">{restaurant?.name ? <><strong>{restaurant.name}</strong> · </> : null}رؤية أوضح لحركة المبيعات وأداء الأصناف، وأدوات يومية تساعدك على إدارة مطعمك من مكان واحد.</p>
        <div className="hero-meta">
          <span><CalendarDays size={14} />{todayLabel}</span>
          <span><ShieldCheck size={14} />بيانات مساحة مستقلة</span>
        </div>
      </div>
      <div className="hero-visual" aria-hidden="true">
        <div className="hero-orbit hero-orbit-one" />
        <div className="hero-orbit hero-orbit-two" />
        <div className="hero-report-window">
          <div className="hero-report-top">
            <span>مؤشرات الأداء</span>
            <div className="hero-window-dots"><i /><i /><i /></div>
          </div>
          <div className="hero-report-content">
            <div className="hero-report-lines"><i /><i /><i /></div>
            <div className="hero-bars-art">
              <i style={{ height: '34%' }} /><i style={{ height: '55%' }} /><i style={{ height: '43%' }} />
              <i style={{ height: '72%' }} /><i style={{ height: '61%' }} /><i style={{ height: '88%' }} />
            </div>
            <svg className="hero-trend-art" viewBox="0 0 300 100" preserveAspectRatio="none">
              <path d="M4 82 C36 76 39 48 72 57 S113 78 143 44 S183 52 207 28 S256 39 296 8" />
              <path className="hero-trend-glow" d="M4 82 C36 76 39 48 72 57 S113 78 143 44 S183 52 207 28 S256 39 296 8" />
            </svg>
          </div>
        </div>
        <div className="hero-floating-card">
          <span><Activity size={17} /></span>
          <div><small>مساحة موحدة</small><strong>كل مؤشراتك في مكان واحد</strong></div>
        </div>
      </div>
      <div className="hero-light hero-light-one" />
      <div className="hero-light hero-light-two" />
    </section>
    <div className="metric-grid">
      <MetricCard icon={Wallet} label="مبيعات اليوم" value={money(stats.revenueToday)} foot="إجمالي ما سُجل اليوم" tone="blue" />
      <MetricCard icon={Users} label="عملاء اليوم" value={stats.todayCustomers} foot="دون الحاجة إلى تسجيل الأسماء" tone="green" />
      <MetricCard icon={ShoppingBag} label="المنتجات المباعة" value={stats.soldUnits} foot="إجمالي الكميات المسجلة" tone="amber" />
      <MetricCard icon={CircleDollarSign} label="متوسط الفاتورة" value={money(stats.average)} foot="لكل عملية بيع" tone="purple" />
    </div>
    <div className="dashboard-grid">
      <section className="panel chart-panel">
        <div className="panel-header"><div><h2>حركة المبيعات الأخيرة</h2><p>قيمة آخر عمليات البيع المسجلة.</p></div><span className="soft-tag"><Activity size={13} /> مباشر من السجل</span></div>
        {chart.length ? <div className="sales-bars">{chart.map((day) => <div className="bar-column" key={day.day}>
          <span className="bar-value">{money(day.revenue).replace(' د.أ', '')}</span>
          <div className="bar-track"><div className="bar-fill" style={{ height: (Number(day.revenue || 0) / max * 100) + '%' }} /></div>
          <span className="bar-label">{dateLabel(day.day + 'T12:00:00+03:00')}</span>
        </div>)}</div> : <EmptyState title="لا توجد مبيعات بعد" text="سجّل أول عملية بيع لتظهر الحركة هنا." />}
      </section>
      <section className="panel quick-panel">
        <div className="panel-header"><div><h2>إجراءات سريعة</h2><p>اختصر خطوات العمل اليومية.</p></div></div>
        <button className="quick-action" onClick={() => onAdd('sale')}><span className="quick-icon orange"><ReceiptText size={18} /></span><span><strong>تسجيل عملية بيع</strong><small>أضف صنفاً وكمية خلال ثوانٍ</small></span><ChevronLeft size={17} /></button>
        <button className="quick-action" onClick={() => onAdd('product')}><span className="quick-icon green"><Utensils size={18} /></span><span><strong>إضافة صنف جديد</strong><small>حدّث قائمة الأصناف والأسعار</small></span><ChevronLeft size={17} /></button>
      </section>
    </div>
    <section className="panel">
      <div className="panel-header"><div><h2>أكثر الأصناف مبيعاً</h2><p>حسب الكميات المسجلة في عمليات البيع.</p></div><span className="text-link">ملخص الأداء</span></div>
      <TopProducts products={best.slice(0, 5)} />
    </section>
    <section className="panel recent-panel">
      <div className="panel-header"><div><h2>أحدث المبيعات</h2><p>آخر العمليات التي تم تسجيلها.</p></div><span className="count-pill">{workspace.sales.length} عملية</span></div>
      <SalesTable sales={(workspace.sales || []).slice(0, 5)} />
    </section>
  </>;
}

function SalesPage({ sales, query, setQuery, onAdd }) {
  return <section className="panel">
    <div className="panel-header list-header"><div><h2>سجل المبيعات</h2><p>كل عملية تحفظ بتاريخها ووقتها الأصليين.</p></div><div className="list-tools"><div className="search-box"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث برقم العملية أو الصنف…" /></div><button className="primary-button" onClick={() => onAdd('sale')}><Plus size={16} />بيع جديد</button></div></div>
    <SalesTable sales={sales} showItems />
  </section>;
}

function ProductsPage({ products, onAdd }) {
  return <section className="panel">
    <div className="panel-header"><div><h2>قائمة الأصناف</h2><p>أضف أصنافك وحدد التصنيف والسعر المناسب.</p></div><button className="primary-button" onClick={() => onAdd('product')}><Plus size={16} />إضافة صنف</button></div>
    {products.length ? <div className="product-grid">{products.map((product, index) => <div className="product-card" key={product.id}>
      <div className={'product-art art-' + (index % 5)}><Utensils size={25} /><span>{product.category || 'عام'}</span></div>
      <div className="product-info"><div><strong>{product.name}</strong><small>{product.category || 'غير مصنف'}</small></div><b>{money(product.price)}</b></div>
      <div className="product-status"><span className="status-dot" />{product.is_active === false ? 'غير نشط' : 'متاح للبيع'}</div>
    </div>)}</div> : <EmptyState title="قائمة الأصناف فارغة" text="ابدأ بإضافة الأطباق والمشروبات التي يقدمها مطعمك." />}
  </section>;
}

function AnalyticsPage({ workspace, stats }) {
  const best = getBestProducts(workspace.sales || []);
  const sales = workspace.sales || [];
  const dailyRows = (stats.salesByDay || []).map((item) => [item.day, Number(item.revenue || 0)]);
  const max = Math.max(1, ...dailyRows.map(([, amount]) => amount));
  return <>
    <div className="metric-grid">
      <MetricCard icon={Wallet} label="إجمالي المبيعات" value={money(stats.revenueAll)} foot="كل العمليات المسجلة" tone="blue" />
      <MetricCard icon={ReceiptText} label="عدد العمليات" value={stats.totalCount} foot="سجل المبيعات" tone="green" />
      <MetricCard icon={Users} label="عملاء اليوم" value={stats.todayCustomers} foot="عملاء معروفون أو زيارات مجهولة" tone="amber" />
      <MetricCard icon={Package} label="الأصناف النشطة" value={stats.activeProducts} foot="في قائمة البيع" tone="purple" />
    </div>
    <div className="dashboard-grid analytics-grid">
      <section className="panel"><div className="panel-header"><div><h2>توزيع المبيعات حسب اليوم</h2><p>إجمالي القيم لكل يوم ظاهر في السجل.</p></div></div>
        {dailyRows.length ? <div className="daily-bars">{dailyRows.map(([label, value]) => <div className="daily-row" key={label}><span>{dateLabel(label + 'T12:00:00+03:00')}</span><div className="daily-track"><i style={{ width: (value / max * 100) + '%' }} /></div><b>{money(value)}</b></div>)}</div> : <EmptyState title="لا تتوفر بيانات كافية" text="سجّل عمليات البيع لبدء التحليل." />}
      </section>
      <section className="panel"><div className="panel-header"><div><h2>ترتيب الأصناف</h2><p>بحسب عدد الوحدات المباعة.</p></div></div><TopProducts products={best} /></section>
    </div>
  </>;
}

function ReportsPage({ sales, onExport }) {
  const total = sales.reduce((sum, sale) => sum + Number(sale.total_amount), 0);
  const card = sales.filter((sale) => sale.payment_method === 'card').reduce((sum, sale) => sum + Number(sale.total_amount), 0);
  return <div className="report-grid">
    <div className="report-intro"><div className="report-icon"><FileSpreadsheet size={24} /></div><p className="eyebrow">تقارير المطعم</p><h2>بياناتك جاهزة للمراجعة</h2><p>تصدير سجل المبيعات بصيغة CSV متوافقة مع Excel، مع تضمين التاريخ والوقت بتوقيت الأردن.</p><button className="primary-button" onClick={onExport}><Download size={17} />تصدير سجل المبيعات</button></div>
    <div className="report-summary"><div><span>إجمالي القيمة المسجلة</span><strong>{money(total)}</strong></div><div><span>عدد عمليات البيع</span><strong>{sales.length}</strong></div><div><span>مبيعات البطاقات</span><strong>{money(card)}</strong></div><div><span>مبيعات النقد</span><strong>{money(total - card)}</strong></div></div>
  </div>;
}

function SettingsPage({ restaurant, account, rememberedAccounts, onSelectAccount, onForgetAccount, onSwitchAccount, onLogout }) {
  return <>
    <AccountSettingsPanel
      account={account} rememberedAccounts={rememberedAccounts}
      onSelectAccount={onSelectAccount} onForgetAccount={onForgetAccount}
      onSwitchAccount={onSwitchAccount} onLogout={onLogout}
    />
    <section className="panel settings-panel">
      <div className="panel-header"><div><h2>بيانات مساحة المطعم</h2><p>معلومات التعريف الأساسية للحساب.</p></div><span className="soft-tag"><ShieldCheck size={14} />محمي</span></div>
      <div className="restaurant-profile-summary">
        {restaurant?.logo_url ? <img src={restaurant.logo_url} alt={'شعار ' + restaurant.name} /> : <span><Store size={22} /></span>}
        <div><strong>{restaurant?.name || 'المطعم'}</strong><small>{restaurant?.owner_name || account?.full_name || 'صاحب المطعم'}</small></div>
      </div>
      <div className="settings-list"><div><span>اسم المطعم</span><strong>{restaurant?.name || '—'}</strong></div><div><span>صاحب المطعم</span><strong>{restaurant?.owner_name || account?.full_name || '—'}</strong></div><div><span>رقم التواصل</span><strong dir="ltr">{restaurant?.owner_phone || '—'}</strong></div><div><span>المحافظة</span><strong>{restaurant?.governorate || '—'}</strong></div><div><span>نوع النشاط</span><strong>{restaurant?.restaurant_type || restaurant?.type || '—'}</strong></div><div><span>الرقم التعريفي</span><strong dir="ltr">{restaurant?.code || '—'}</strong></div><div><span>المنطقة الزمنية</span><strong>Asia/Amman · الأردن</strong></div><div><span>حالة الحساب</span><strong className="status-text">{restaurant?.status === 'active' ? 'نشط' : 'موقوف'}</strong></div></div>
      <div className="settings-hint">في الإصدار الأول، تعديل بيانات الحساب يتم من خلال مدير المنصة لضمان صحة بيانات المطعم وسلامة الصلاحيات.</div>
    </section>
  </>;
}

function AccountSettingsPanel({ account, rememberedAccounts, onSelectAccount, onForgetAccount, onSwitchAccount, onLogout }) {
  return <section className="panel account-settings-panel">
    <div className="panel-header">
      <div><h2>إدارة الحسابات والجلسات</h2><p>افتح حساباً محفوظاً، أو سجّل الدخول بحساب آخر، أو أنهِ جلسة هذا الجهاز من هنا.</p></div>
      <span className="soft-tag"><ShieldCheck size={14} />جلسات مستقلة</span>
    </div>
    <div className="saved-account-list">
      {(rememberedAccounts || []).map((item) => {
        const current = item.email?.toLowerCase() === account?.email?.toLowerCase();
        return <div className={'saved-account-row ' + (current ? 'current' : '')} key={item.email}>
          <span className="saved-account-icon">{item.portal === 'platform' ? <ShieldCheck size={18} /> : <Store size={18} />}</span>
          <div className="saved-account-details"><strong>{item.email}</strong><small>{item.portal === 'platform' ? 'مدير المنصة' : 'مدير مطعم'}{current ? ' · الحساب الحالي' : ' · جلسة محفوظة على هذا الجهاز'}</small></div>
          {current ? <span className="status-badge active"><i />نشط</span> : <button className="secondary-button saved-account-open" onClick={() => onSelectAccount(item)}>فتح الحساب</button>}
          {!current && <button className="remembered-remove" title="إزالة جلسة الحساب من هذا الجهاز" aria-label="إزالة الحساب المحفوظ" onClick={() => onForgetAccount(item.email)}><X size={14} /></button>}
        </div>;
      })}
      {!rememberedAccounts?.length && <EmptyState title="لا توجد حسابات محفوظة" text="سيظهر الحساب هنا بعد تسجيل الدخول وحفظه على هذا الجهاز." />}
    </div>
    <div className="account-session-actions">
      <button className="secondary-button" onClick={onSwitchAccount}><ArrowLeftRight size={16} />تسجيل الدخول بحساب آخر</button>
      <button className="danger-button" onClick={onLogout}><LogOut size={16} />تسجيل الخروج من هذا الجهاز</button>
    </div>
    <div className="settings-hint">لا نخزن كلمات المرور في المتصفح. يحفظ Supabase جلسة كل حساب بصورة مستقلة على هذا الجهاز ويجددها تلقائياً. تسجيل الخروج ينهي الجلسة الحالية على هذا الجهاز فقط، ولا ينهي جلسات الحساب على الأجهزة الأخرى.</div>
  </section>;
}

function getBestProducts(sales) {
  const totals = new Map();
  sales.forEach((sale) => (sale.items || []).forEach((item) => {
    const name = item.product_name || item.products?.name || 'صنف';
    const current = totals.get(name) || { name, quantity: 0, revenue: 0 };
    current.quantity += Number(item.quantity);
    current.revenue += Number(item.line_total || Number(item.quantity) * Number(item.unit_price));
    totals.set(name, current);
  }));
  return [...totals.values()].sort((a, b) => b.quantity - a.quantity);
}

function TopProducts({ products }) {
  if (!products.length) return <EmptyState title="لا توجد مبيعات أصناف" text="ستظهر هنا الأصناف بعد تسجيل المبيعات." />;
  const max = Math.max(1, ...products.map((item) => item.quantity));
  return <div className="top-products">{products.map((item, index) => <div className="top-product-row" key={item.name}><span className="rank">{String(index + 1).padStart(2, '0')}</span><div className="top-product-name"><strong>{item.name}</strong><div className="rank-track"><i style={{ width: (item.quantity / max * 100) + '%' }} /></div></div><span className="product-qty">{item.quantity} قطعة</span><b>{money(item.revenue)}</b></div>)}</div>;
}

function SalesTable({ sales, showItems = false }) {
  if (!sales.length) return <EmptyState title="لا توجد عمليات بيع" text="ستظهر عمليات البيع هنا فور تسجيلها." />;
  return <div className="table-wrap"><table><thead><tr><th>رقم العملية</th>{showItems && <th>الأصناف</th>}<th>التاريخ والوقت</th><th>طريقة الدفع</th><th>الإجمالي</th></tr></thead><tbody>
    {sales.map((sale) => <tr key={sale.id}><td><span className="sale-id">#{String(sale.id).slice(-6)}</span></td>{showItems && <td>{(sale.items || []).map((item) => item.product_name + ' × ' + item.quantity).join('، ') || '—'}</td>}<td><span className="date-cell"><Clock3 size={13} />{dateTime(sale.created_at)}</span></td><td><span className={'payment-tag ' + (sale.payment_method === 'card' ? 'card' : 'cash')}>{sale.payment_method === 'card' ? 'بطاقة' : sale.payment_method === 'other' ? 'أخرى' : 'نقداً'}</span></td><td className="amount-cell">{money(sale.total_amount)}</td></tr>)}
  </tbody></table></div>;
}

function RestaurantTable({ restaurants, onToggle, onEdit, onResetPassword, isDemo }) {
  if (!restaurants.length) return <EmptyState title="لا توجد مطاعم بعد" text="أنشئ أول حساب مطعم لبدء استخدام المنصة." />;
  return <div className="table-wrap"><table><thead><tr><th>المطعم</th><th>صاحب المطعم</th><th>الهاتف</th><th>المحافظة</th><th>نوع النشاط</th><th>الرقم التعريفي</th><th>تاريخ الإنشاء</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>
    {restaurants.map((item, index) => {
      const owner = item.owner || null;
      const ownerName = owner?.full_name || item.owner_name || 'غير محدد';
      const ownerEmail = owner?.email || item.owner_email || '';
      return <tr key={item.id}>
        <td><div className="table-person">
          {item.logo_url ? <img className="restaurant-table-logo" src={item.logo_url} alt="" /> : <span className={'restaurant-avatar rest-' + (index % 4)}><Store size={16} /></span>}
          <strong>{item.name}</strong>
        </div></td>
        <td><div className="restaurant-owner"><span className="owner-avatar"><UserRound size={14} /></span><div><strong>{ownerName}</strong><small dir="ltr">{ownerEmail || 'لا يوجد بريد مسجل'}</small></div></div></td>
        <td>{item.owner_phone ? <a className="owner-phone-link" href={'tel:' + item.owner_phone} dir="ltr">{item.owner_phone}</a> : '—'}</td>
        <td>{item.governorate || '—'}</td>
        <td>{item.restaurant_type || item.type || 'عام'}</td>
        <td><span className="code-pill" dir="ltr">{item.code || '—'}</span></td>
        <td>{item.created_at ? dateLabel(item.created_at) : '—'}</td>
        <td><span className={'status-badge ' + (item.status === 'active' ? 'active' : 'paused')}><i />{item.status === 'active' ? 'نشط' : 'موقوف'}</span></td>
        <td><div className="restaurant-row-actions">
          <button className="table-action" onClick={() => onToggle(item)} title={item.status === 'active' ? 'إيقاف المطعم' : 'تفعيل المطعم'}>{item.status === 'active' ? 'إيقاف' : 'تفعيل'}</button>
          <button className="table-action" onClick={() => onEdit(item)} title="تعديل بيانات المطعم"><Pencil size={13} /> تعديل</button>
          {!isDemo && <button className="table-action reset-password-action" onClick={() => onResetPassword(item)} title="إعادة تعيين كلمة المرور"><KeyRound size={13} /> كلمة المرور</button>}
        </div></td>
      </tr>;
    })}
  </tbody></table></div>;
}

function RestaurantApplicationsPanel({ applications, onReview, busy }) {
  const pending = applications.filter((item) => item.status === 'pending_review').length;
  const awaitingEmail = applications.filter((item) => item.status === 'awaiting_email').length;
  if (!applications.length) return <section className="panel"><EmptyState title="لا توجد طلبات تسجيل بعد" text="ستظهر هنا طلبات أصحاب المطاعم بعد إرسال النموذج." /></section>;
  return <>
    <div className="application-stats">
      <div><span>بانتظار مراجعة المدير</span><strong>{pending}</strong></div>
      <div><span>بانتظار تأكيد البريد</span><strong>{awaitingEmail}</strong></div>
      <div><span>إجمالي الطلبات</span><strong>{applications.length}</strong></div>
    </div>
    <div className="application-card-grid">
      {applications.map((item) => {
        const verified = Boolean(item.email_verified_at);
        const canReview = item.status === 'pending_review' && verified;
        return <article className="application-card" key={item.id}>
          <div className="application-card-head">
            <div className="application-brand-image">
              {item.logo_url ? <img src={item.logo_url} alt={'صورة ' + item.restaurant_name} /> : <Store size={25} />}
            </div>
            <div className="application-card-title"><h3>{item.restaurant_name}</h3><span>{item.restaurant_type} · {item.governorate}</span></div>
            <span className={'application-status-tag ' + item.status}>{item.status === 'awaiting_email' ? 'البريد غير مؤكد' : item.status === 'pending_review' ? 'بانتظار المراجعة' : item.status === 'approved' ? 'تم الاعتماد' : 'مرفوض'}</span>
          </div>
          <div className="application-owner-info">
            <div><span>صاحب المطعم</span><strong>{item.owner_name}</strong></div>
            <div><span>البريد الإلكتروني</span><strong dir="ltr">{item.email}</strong></div>
            <div><span>رقم التواصل</span><strong><a href={'tel:' + item.owner_phone} dir="ltr">{item.owner_phone}</a></strong></div>
            <div><span>تاريخ الطلب</span><strong>{item.created_at ? dateTime(item.created_at) : '—'}</strong></div>
          </div>
          <div className={'application-email-check ' + (verified ? 'verified' : 'unverified')}>
            {verified ? <BadgeCheck size={15} /> : <MailCheck size={15} />}
            {verified ? 'تم التحقق من ملكية البريد الإلكتروني' : 'لا يمكن اعتماد الطلب قبل أن يؤكد صاحبه البريد'}
          </div>
          {item.review_note && <p className="application-review-note">{item.review_note}</p>}
          <div className="application-card-actions">
            <button className="primary-button" disabled={!canReview || busy} onClick={() => onReview(item, 'approve')}><Check size={15} /> اعتماد وإنشاء الحساب</button>
            <button className="danger-button" disabled={!canReview || busy} onClick={() => onReview(item, 'reject')}>رفض الطلب</button>
          </div>
        </article>;
      })}
    </div>
  </>;
}

function EditRestaurantForm({ restaurant, busy, onSubmit }) {
  const [restaurantName, setRestaurantName] = useState(restaurant.name || '');
  const [restaurantType, setRestaurantType] = useState(restaurant.restaurant_type || restaurant.type || 'مطعم عام');
  const [ownerName, setOwnerName] = useState(restaurant.owner?.full_name || restaurant.owner_name || '');
  const managerUserId = restaurant.owner?.id || restaurant.owners?.[0]?.id || '';

  return <form className="form-stack modal-form" onSubmit={(event) => {
    event.preventDefault();
    onSubmit({ restaurantId: restaurant.id, managerUserId, restaurantName, restaurantType, ownerName });
  }}>
    <Field label="اسم المطعم"><input value={restaurantName} onChange={(event) => setRestaurantName(event.target.value)} required minLength="2" maxLength="90" /></Field>
    <Field label="نوع النشاط"><select value={restaurantType} onChange={(event) => setRestaurantType(event.target.value)}><option>مطعم عام</option><option>وجبات سريعة</option><option>شاورما</option><option>بيتزا ومخبوزات</option><option>برغر</option><option>دجاج وبروستد</option><option>مقهى</option><option>حلويات</option><option>نشاط آخر</option></select></Field>
    <Field label="اسم صاحب المطعم"><input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} required minLength="2" maxLength="90" /></Field>
    <div className="settings-hint">سيتم تحديث اسم صاحب المطعم في ملف الحساب المرتبط، دون تغيير البريد الإلكتروني أو حذف أي بيانات.</div>
    <button className="primary-button full-button" type="submit" disabled={busy || !managerUserId}>{busy ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}<Check size={17} /></button>
    {!managerUserId && <p className="form-error">لا يوجد حساب مدير مرتبط بهذا المطعم لتعديل اسم صاحبه.</p>}
  </form>;
}

function ResetRestaurantPasswordForm({ restaurant, busy, onSubmit }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState('');
  const manager = restaurant.owner || restaurant.owners?.[0] || null;

  const submit = (event) => {
    event.preventDefault();
    if (!manager?.id) { setValidationError('لا يوجد حساب مدير مرتبط بهذا المطعم.'); return; }
    if (password.length < 12 || password.length > 128) { setValidationError('يجب أن تكون كلمة المرور بين 12 و128 حرفاً.'); return; }
    if (password !== confirmPassword) { setValidationError('تأكيد كلمة المرور غير مطابق.'); return; }
    setValidationError('');
    onSubmit({ restaurantId: restaurant.id, managerUserId: manager.id, password });
  };

  return <form className="form-stack modal-form" onSubmit={submit}>
    <div className="password-target"><span className="owner-avatar"><UserRound size={15} /></span><div><strong>{manager?.full_name || 'مدير المطعم'}</strong><small dir="ltr">{manager?.email || 'البريد غير متاح'}</small></div></div>
    <Field label="كلمة المرور الجديدة"><input type="password" value={password} onChange={(event) => { setPassword(event.target.value); setValidationError(''); }} minLength="12" maxLength="128" autoComplete="new-password" required /></Field>
    <Field label="تأكيد كلمة المرور"><input type="password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setValidationError(''); }} minLength="12" maxLength="128" autoComplete="new-password" required /></Field>
    {validationError && <p className="form-error" role="alert">{validationError}</p>}
    <div className="settings-hint">ستُستبدل كلمة المرور الحالية بهذه الكلمة. لن تُعرض كلمة المرور القديمة أو تُخزّن في سجل المطعم. إعادة التعيين تغيّر كلمة المرور فقط ولا تنهي تلقائياً الجلسات المفتوحة على الأجهزة الأخرى.</div>
    <button className="primary-button full-button" type="submit" disabled={busy || !manager?.id}>{busy ? 'جارٍ التحديث…' : 'تأكيد إعادة تعيين كلمة المرور'}<KeyRound size={16} /></button>
  </form>;
}

function EmptyState({ title, text }) {
  return <div className="empty-state"><div className="empty-icon"><Package size={22} /></div><strong>{title}</strong><p>{text}</p></div>;
}

function Modal({ title, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-card"><div className="modal-heading"><div><p className="eyebrow">Nabdjo</p><h2>{title}</h2></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div>{children}</div>
  </div>;
}

function Field({ label, children }) { return <label className="form-field"><span>{label}</span>{children}</label>; }

function RestaurantForm({ onSubmit, busy }) {
  const [restaurantName, setName] = useState('');
  const [restaurantType, setType] = useState('مطعم عام');
  const [ownerName, setOwner] = useState('');
  const [ownerEmail, setEmail] = useState('');
  const [ownerPassword, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const submit = (event) => {
    event.preventDefault();
    if (isSupabaseConfigured && (ownerPassword.length < 12 || ownerPassword.length > 128)) {
      setPasswordError('كلمة المرور المؤقتة يجب أن تكون بين 12 و128 حرفاً. أدخل كلمة مرور أطول ثم حاول مجدداً.');
      return;
    }
    setPasswordError('');
    onSubmit({ restaurantName, restaurantType, ownerName, ownerEmail, ownerPassword });
  };
  return <form className="form-stack modal-form" onSubmit={submit}>
    <Field label="اسم المطعم"><input value={restaurantName} onChange={(e) => setName(e.target.value)} required maxLength="90" placeholder="مثال: مطعم مذاق البلد" /></Field>
    <Field label="نوع النشاط"><select value={restaurantType} onChange={(e) => setType(e.target.value)}><option>مطعم عام</option><option>وجبات سريعة</option><option>شاورما</option><option>بيتزا ومخبوزات</option><option>برغر</option><option>دجاج وبروستد</option><option>مقهى</option><option>حلويات</option><option>نشاط آخر</option></select></Field>
    <div className="form-divider">بيانات مدير المطعم</div>
    <Field label="اسم المسؤول"><input value={ownerName} onChange={(e) => setOwner(e.target.value)} required maxLength="90" placeholder="الاسم الكامل" /></Field>
    {!isSupabaseConfigured ? <p className="form-hint">وضع العرض التجريبي لا ينشئ بيانات دخول حقيقية.</p> : <>
      <Field label="البريد الإلكتروني (اسم الدخول)"><input type="email" value={ownerEmail} onChange={(e) => setEmail(e.target.value)} required placeholder="manager@restaurant.com" /></Field>
      <Field label="كلمة مرور مؤقتة"><input type="password" value={ownerPassword} onChange={(e) => { setPassword(e.target.value); setPasswordError(''); }} minLength="12" maxLength="128" required autoComplete="new-password" placeholder="12 حرفاً على الأقل" /></Field>
      {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
    </>}
    <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء حساب المطعم'}<ArrowLeft size={17} /></button>
  </form>;
}

function ProductForm({ onSubmit, busy }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('الشاورما');
  const [price, setPrice] = useState('');
  return <form className="form-stack modal-form" onSubmit={(e) => { e.preventDefault(); onSubmit({ name, category, price }); }}>
    <Field label="اسم الصنف"><input value={name} onChange={(e) => setName(e.target.value)} required maxLength="90" placeholder="مثال: شاورما عربي" /></Field>
    <Field label="التصنيف"><input value={category} onChange={(e) => setCategory(e.target.value)} maxLength="50" placeholder="مثال: المقبلات" list="category-options" /><datalist id="category-options"><option value="الشاورما" /><option value="الدجاج والبروستد" /><option value="البرغر" /><option value="البيتزا" /><option value="المقبلات" /><option value="المشروبات" /></datalist></Field>
    <Field label="سعر البيع (دينار أردني)"><input type="number" value={price} onChange={(e) => setPrice(e.target.value)} min="0.001" max="99999" step="0.001" required placeholder="0.000" /></Field>
    <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ الصنف'}<Check size={17} /></button>
  </form>;
}

function SaleForm({ onSubmit, busy, products }) {
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [quantity, setQuantity] = useState('1');
  const [paymentMethod, setPayment] = useState('cash');
  const [notes, setNotes] = useState('');
  const product = products.find((p) => p.id === productId);
  const total = Number(product?.price || 0) * Number(quantity || 0);
  return <form className="form-stack modal-form" onSubmit={(e) => { e.preventDefault(); onSubmit({ productId, quantity, paymentMethod, notes }); }}>
    {!products.length && <div className="form-error">أضف صنفاً واحداً على الأقل قبل تسجيل البيع.</div>}
    <Field label="الصنف"><select value={productId} onChange={(e) => setProductId(e.target.value)} required>{products.filter((p) => p.is_active !== false).map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select></Field>
    <div className="form-two"><Field label="الكمية"><input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} min="1" max="10000" step="1" required /></Field><Field label="طريقة الدفع"><select value={paymentMethod} onChange={(e) => setPayment(e.target.value)}><option value="cash">نقداً</option><option value="card">بطاقة</option><option value="other">أخرى</option></select></Field></div>
    <Field label="ملاحظة (اختياري)"><input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength="250" placeholder="تفاصيل إضافية" /></Field>
    <div className="sale-total"><span>الإجمالي</span><strong>{money(total)}</strong><small>تُحفظ العملية مع التاريخ والوقت تلقائياً، دون طلب اسم العميل.</small></div>
    <button className="primary-button full-button" type="submit" disabled={busy || !products.length || total <= 0}>{busy ? 'جارٍ التسجيل…' : 'حفظ عملية البيع'}<Check size={17} /></button>
  </form>;
}

export default App;