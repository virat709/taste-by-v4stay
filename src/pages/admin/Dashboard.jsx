import { useEffect, useState, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, UtensilsCrossed, Grid2x2, LogOut, Bell, BarChart3, Settings, ExternalLink, MessageSquare, Users, Hotel } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { doc, onSnapshot, collection, query, orderBy, updateDoc, setDoc, serverTimestamp, Timestamp, limit } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { printReceipt, printKitchenTicket } from '../../components/ReceiptTemplate';
import { getEffectivePlan, getTrialDaysRemaining } from '../../lib/subscription';

// Numeric coercion helper — orders can come from external sources (V4Stay hotel
// integration) where totals may arrive as strings; toFixed/arithmetics crash otherwise.
const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ─── Shared Layout ─────────────────────────────────────────────────────────────
export function AdminLayout({ children, restaurantName }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => { await logout(); navigate('/auth'); };

  const navItems = [
    { to: '/admin', icon: <LayoutDashboard size={20} />, label: 'Dashboard' },
    { to: '/admin/menu', icon: <UtensilsCrossed size={20} />, label: 'Menu Manager' },
    { to: '/admin/tables', icon: <Grid2x2 size={20} />, label: 'Tables & QR' },
    { to: '/admin/analytics', icon: <BarChart3 size={20} />, label: 'Analytics' },
    { to: '/admin/feedback', icon: <MessageSquare size={20} />, label: 'Feedback' },
    { to: '/admin/staff', icon: <Users size={20} />, label: 'Waiters' },
    { to: '/admin/hotel-partners', icon: <Hotel size={20} />, label: 'Hotel Partners' },
    { to: '/admin/settings', icon: <Settings size={20} />, label: 'Settings' },
  ];

  const sidebar = (inDrawer) => (
    <div style={{ padding: inDrawer ? '0' : '24px 12px', display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: inDrawer ? '24px 12px 16px' : '8px 12px', marginBottom: inDrawer ? '0' : '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: '800', fontSize: '1.6rem', letterSpacing: '-0.5px' }}>
          <img src="/logo.png" alt="QResto" style={{ height: '32px', width: 'auto', borderRadius: '8px' }} />
          <span>QResto</span>
        </div>
        {restaurantName && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px', fontWeight: '500' }}>{restaurantName}</div>}
      </div>

      <nav style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {navItems.map(item => {
          const active = pathname === item.to;
          return (
            <Link key={item.to} to={item.to} onClick={() => setSidebarOpen(false)} style={{
              display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', borderRadius: '12px',
              textDecoration: 'none', fontWeight: '600', fontSize: '0.92rem', transition: 'all 0.2s',
              background: active ? 'rgba(245,158,11,0.12)' : 'transparent',
              color: active ? 'var(--primary)' : 'var(--text-muted)',
            }}>
              {item.icon} {item.label}
            </Link>
          );
        })}
      </nav>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
        <div style={{ padding: '8px 14px', fontSize: '0.8rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.email}</div>
        <div style={{ display: 'flex', gap: '8px', padding: '4px 14px 8px', fontSize: '0.75rem' }}>
          <span style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => window.open('/terms', '_blank')}>Terms</span>
          <span style={{ color: 'var(--text-muted)' }}>·</span>
          <span style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => window.open('/privacy', '_blank')}>Privacy</span>
          <span style={{ color: 'var(--text-muted)' }}>·</span>
          <span style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => window.open('/contact', '_blank')}>Contact</span>
        </div>
        <button onClick={handleLogout} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderRadius: '12px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', fontWeight: '600', fontSize: '0.92rem', width: '100%', fontFamily: 'inherit' }}>
          <LogOut size={18} /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', backgroundColor: 'var(--bg-color)', fontFamily: 'Outfit, sans-serif' }}>
      {/* Sidebar Overlay (mobile) */}
      <div className={`admin-sidebar-overlay ${sidebarOpen ? 'show' : ''}`} onClick={() => setSidebarOpen(false)} />

      {/* Sidebar (desktop) + Drawer (mobile) */}
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`} style={{ width: '250px', minWidth: '250px', background: 'var(--surface)', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
        {sidebar(false)}
      </aside>

      {/* Mobile Header */}
      <div className="admin-header-mobile" style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '12px 16px', display: 'none', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => setSidebarOpen(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '6px', color: 'var(--text-main)' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '1.2rem' }}>
          <img src="/logo.png" alt="QResto" style={{ height: '24px', width: 'auto', borderRadius: '6px' }} />
          <span>QResto</span>
        </div>
        <div style={{ width: '36px' }} />
      </div>

      <main className="admin-main" style={{ flex: 1, padding: '36px', overflowY: 'auto', height: '100vh' }}>
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100, background: 'var(--surface)', borderTop: '1px solid var(--border)', display: 'none', padding: '4px 0', paddingBottom: 'env(safe-area-inset-bottom, 4px)' }}
        className="admin-bottom-nav">
        <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
          {navItems.slice(0, 5).map(item => {
            const active = pathname === item.to;
            return (
              <Link key={item.to} to={item.to} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '6px 8px', textDecoration: 'none', fontSize: '0.65rem', fontWeight: active ? '700' : '500', color: active ? 'var(--primary)' : 'var(--text-muted)', transition: 'color 0.15s' }}>
                {item.icon} {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Dashboard Page ─────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [restaurant, setRestaurant] = useState(null);
  const [orders, setOrders] = useState([]);
  const audioRef = useRef(null);
  const prevPendingCount = useRef(0);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      doc(db, 'restaurants', user.uid),
      (snap) => {
        if (snap.exists()) {
          setRestaurant(snap.data());
        } else {
          // Auto-provision (Google sign-up users never run the email signup flow).
          // Include a 14-day trial so ordering is NOT locked on the Free plan.
          const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
          const defaultData = {
            ownerId: user.uid,
            email: user.email || '',
            name: user.displayName || 'My Restaurant',
            currency: '₹',
            taxRate: 0,
            plan: 'trial',
            trialStartedAt: serverTimestamp(),
            trialEndsAt: Timestamp.fromDate(trialEnd),
            createdAt: serverTimestamp()
          };
          setDoc(doc(db, 'restaurants', user.uid), defaultData).catch(() => {});
          setRestaurant(defaultData);
        }
      },
      (err) => console.error('Restaurant snapshot error:', err)
    );
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'restaurants', user.uid, 'orders'), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(
      q,
      snap => setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => {
        console.error('Orders snapshot error:', err);
        if (err.code === 'FAILED_PRECONDITION') {
          const projectId = 'restaurant-saas-menu-automaion';
          console.warn(`Create the required Firestore composite index in the Firebase Console for project: ${projectId}`);
        }
      }
    );
  }, [user]);

  const currency = restaurant?.currency || '₹';
  const todayOrders = orders.filter(o => {
    const d = o.createdAt?.toDate?.();
    return d && d.toDateString() === new Date().toDateString();
  });
  // Cancelled orders must not count towards revenue
  const todayRevenue = todayOrders.reduce((s, o) => s + (o.status === 'cancelled' ? 0 : toNum(o.total)), 0);
  const pendingOrders = orders.filter(o => o.status === 'pending');

  useEffect(() => {
    if (pendingOrders.length > prevPendingCount.current && prevPendingCount.current > 0) {
      try { audioRef.current?.play(); } catch { /* ignore audio play error */ }
    }
    prevPendingCount.current = pendingOrders.length;
  }, [pendingOrders.length]);

  const updateStatus = async (orderId, status) => {
    try {
      await updateDoc(doc(db, 'restaurants', user.uid, 'orders', orderId), { status });
    } catch (err) {
      console.error('Update status failed:', err);
    }
  };

  const markSentToKitchen = async (orderId) => {
    try {
      await updateDoc(doc(db, 'restaurants', user.uid, 'orders', orderId), { sentToKitchen: true });
    } catch (err) {
      console.error('Mark sent to kitchen failed:', err);
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <AdminLayout restaurantName={restaurant?.name}>
      <audio ref={audioRef} src="data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACAf39/f4B/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+AgH9/f3+Ag" />
      {/* Mini Top Row: Greeting, Trial Badge & Preview Button */}
      <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h1 style={{ fontSize: '1.25rem', fontWeight: '800' }}>
            {greeting}, {restaurant?.name || 'Restaurant'} 👋
          </h1>
          {restaurant && (() => {
            const effective = getEffectivePlan(restaurant);
            if (effective === 'paid') return null;
            const isTrial = effective === 'trial';
            const daysLeft = getTrialDaysRemaining(restaurant);
            const label = isTrial
              ? `Free Trial — ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`
              : 'Trial Expired — Upgrade';
            return (
              <span style={{ 
                fontSize: '0.72rem', 
                fontWeight: '700', 
                background: isTrial ? 'rgba(245,158,11,0.08)' : 'rgba(255,71,87,0.08)', 
                color: isTrial ? '#f59e0b' : '#ff4757', 
                padding: '3px 8px', 
                borderRadius: '6px', 
                border: `1px solid ${isTrial ? 'rgba(245,158,11,0.15)' : 'rgba(255,71,87,0.12)'}`,
                display: 'inline-flex',
                alignItems: 'center',
                cursor: 'pointer'
              }} onClick={() => navigate('/admin/settings')}>
                {label}
              </span>
            );
          })()}
        </div>
        <button onClick={() => window.open(`/menu/${user.uid}/1`, '_blank')} className="btn-secondary" style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '0.82rem', height: '32px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ExternalLink size={14} /> Preview Menu
        </button>
      </div>

      {/* Mini Stats Bar */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', background: 'var(--surface)', borderRadius: '12px', padding: '8px 16px', border: '1px solid var(--border)', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>Today's Orders:</span>
          <span style={{ fontWeight: '800' }}>{todayOrders.length}</span>
          <span style={{ fontSize: '0.72rem', background: '#ff475715', color: '#ff4757', padding: '1px 5px', borderRadius: '4px', fontWeight: '700' }}>{pendingOrders.length} pending</span>
        </div>
        <div style={{ width: '1px', height: '14px', background: 'var(--border)' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>Today's Revenue:</span>
          <span style={{ fontWeight: '800', color: '#2ed573' }}>{currency}{todayRevenue.toFixed(0)}</span>
        </div>
        <div style={{ width: '1px', height: '14px', background: 'var(--border)' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>Total Orders:</span>
          <span style={{ fontWeight: '800', color: '#1e90ff' }}>{orders.length}</span>
        </div>
      </div>

      {/* Live Orders Card */}
      <div style={{ background: 'var(--surface)', borderRadius: '16px', border: '1px solid var(--border)', overflow: 'hidden' }}>
        <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '0.95rem', fontWeight: '700' }}>Live Orders & History</h2>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <span style={{ width: '6px', height: '6px', background: '#2ed573', borderRadius: '50%', display: 'inline-block', animation: 'pulse 2s infinite' }} />
            Real-time
          </span>
        </div>
        <div style={{ maxHeight: 'calc(100vh - 220px)', overflowY: 'auto' }}>
          {orders.length === 0 ? (
            <div style={{ padding: '60px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Bell size={48} style={{ marginBottom: '16px', opacity: 0.2 }} />
              <h3 style={{ marginBottom: '8px', fontWeight: '600' }}>No orders yet</h3>
              <p>Orders placed by guests will appear here in real time.</p>
            </div>
          ) : (
            orders.map(order => (
              <OrderRow key={order.id} order={order} restaurant={restaurant} currency={currency} onUpdateStatus={updateStatus} onMarkSentToKitchen={markSentToKitchen} />
            ))
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

function OrderRow({ order, restaurant, currency, onUpdateStatus, onMarkSentToKitchen }) {
  // Hotel orders (V4Stay): the restaurant side ends at "ready" — the hotel
  // staff delivers to the room and V4Stay writes the final 'delivered' status.
  const statusConfig = order.source === 'hotel'
    ? {
        pending: { label: 'Pending', color: '#ff9f43', next: 'confirmed', nextLabel: 'Confirm' },
        confirmed: { label: 'Confirmed', color: '#3b82f6', next: 'preparing', nextLabel: 'Start' },
        preparing: { label: 'Preparing', color: '#1e90ff', next: 'ready', nextLabel: 'Ready' },
        ready: { label: 'Ready', color: '#2ed573', next: null },
        delivered: { label: 'Delivered', color: '#10b981', next: null },
        cancelled: { label: 'Cancelled', color: '#ff4757', next: null },
      }
    : {
        pending: { label: 'Pending', color: '#ff9f43', next: 'preparing', nextLabel: 'Start' },
        confirmed: { label: 'Confirmed', color: '#3b82f6', next: 'preparing', nextLabel: 'Start' },
        preparing: { label: 'Preparing', color: '#1e90ff', next: 'ready', nextLabel: 'Ready' },
        ready: { label: 'Ready', color: '#2ed573', next: 'completed', nextLabel: 'Complete' },
        completed: { label: 'Done', color: '#a4b0be', next: null },
        delivered: { label: 'Delivered', color: '#10b981', next: null },
        cancelled: { label: 'Cancelled', color: '#ff4757', next: null },
      };
  const cfg = statusConfig[order.status] || statusConfig.pending;
  const time = order.createdAt?.toDate?.()?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const isSent = order.sentToKitchen;
  const kitchenBtnBg = isSent 
    ? 'linear-gradient(135deg, #ff9f43, #ff6b35)' // Orange
    : 'linear-gradient(135deg, #2ed573, #26af5f)'; // Green
  const kitchenBtnShadow = isSent
    ? '0 2px 6px rgba(255,159,67,0.15)'
    : '0 2px 6px rgba(46,213,115,0.15)';
  const kitchenBtnText = isSent ? 'Sent' : 'Kitchen';

  const handleKitchenPrint = () => {
    const opened = printKitchenTicket(order);
    if (opened && onMarkSentToKitchen) {
      onMarkSentToKitchen(order.id);
    }
  };

  return (
    <div className="order-row-mobile" style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', minHeight: '56px' }}>
      {/* Left side: Table Number & Items List */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
        {/* Table badge with icon */}
        <div style={{ 
          background: 'rgba(255, 71, 87, 0.08)', 
          color: 'var(--primary)', 
          padding: '5px 10px', 
          borderRadius: '8px', 
          fontSize: '0.88rem', 
          fontWeight: '800', 
          whiteSpace: 'nowrap',
          display: 'flex',
          alignItems: 'center',
          gap: '4px'
        }}>
          {order.source === 'hotel' ? `🏨 Room ${order.roomNumber || '?'}` : `🪑 ${order.tableNumber || '?'}`}
        </div>

        {/* Inline Items List */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.94rem', fontWeight: '500', color: 'var(--text-main)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {order.items?.map((item, idx) => (
              <span key={`${item.id || item.name}-${idx}`}>
                {idx > 0 && ', '}
                <span style={{ fontWeight: '700' }}>{item.qty}x</span> {item.name}
                {item.modifiers?.length > 0 && ` (${item.modifiers.map(m => m.optionName).join(', ')})`}
              </span>
            ))}
          </div>
          {order.instructions && (
            <div style={{ fontSize: '0.82rem', color: '#ff4757', fontWeight: '600', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', marginTop: '2px' }}>
              📝 {order.instructions}
            </div>
          )}
          {order.source === 'hotel' && ['preparing', 'ready'].includes(order.status) && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
              🛵 Hotel staff delivers — they mark it Delivered
            </div>
          )}
        </div>
      </div>

      {/* Right side: Price, Status & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
        <span style={{ fontWeight: '800', fontSize: '0.98rem', minWidth: '70px', textAlign: 'right' }}>
          {currency}{toNum(order.total).toFixed(0)}
        </span>
        
        <span style={{ 
          background: `${cfg.color}10`, 
          color: cfg.color, 
          borderRadius: '6px', 
          padding: '4px 10px', 
          fontSize: '0.8rem', 
          fontWeight: '800', 
          textTransform: 'uppercase',
          border: `1px solid ${cfg.color}18`
        }}>
          {cfg.label}
        </span>
        
        {cfg.next && (
          <button onClick={() => onUpdateStatus(order.id, cfg.next)} style={{ 
            background: cfg.next === 'ready' ? '#2ed573' : cfg.next === 'completed' ? '#a4b0be' : 'var(--primary)', 
            border: 'none', 
            borderRadius: '8px', 
            padding: '6px 14px', 
            cursor: 'pointer', 
            fontSize: '0.85rem', 
            fontWeight: '700', 
            fontFamily: 'inherit', 
            color: 'white', 
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
          }}>
            {cfg.nextLabel}
          </button>
        )}
        
        {order.status === 'pending' && (
          <button onClick={() => onUpdateStatus(order.id, 'cancelled')} style={{ 
            background: 'transparent', 
            border: '1px solid var(--border)', 
            borderRadius: '8px', 
            padding: '5px 12px', 
            cursor: 'pointer', 
            fontSize: '0.82rem', 
            fontWeight: '600', 
            fontFamily: 'inherit', 
            color: 'var(--text-muted)' 
          }}>
            Cancel
          </button>
        )}

        <button onClick={handleKitchenPrint} style={{ 
          background: kitchenBtnBg, 
          border: 'none', 
          borderRadius: '8px', 
          padding: '6px 14px', 
          cursor: 'pointer', 
          fontSize: '0.85rem', 
          fontWeight: '700', 
          fontFamily: 'inherit', 
          color: 'white', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '4px', 
          boxShadow: kitchenBtnShadow 
        }}>
          {kitchenBtnText}
        </button>

        <button onClick={() => printReceipt(order, restaurant)} style={{ 
          background: 'var(--bg-color)', 
          border: '1px solid var(--border)', 
          borderRadius: '8px', 
          padding: '6px 14px', 
          cursor: 'pointer', 
          fontSize: '0.85rem', 
          fontWeight: '600', 
          fontFamily: 'inherit', 
          color: 'var(--text-main)', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '4px' 
        }}>
          Print
        </button>

        <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: '500', minWidth: '60px', textAlign: 'right' }}>
          {time}
        </span>
      </div>
    </div>
  );
}
