import { useEffect, useState } from 'react';
import { AdminLayout } from './Dashboard';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { doc, getDoc, updateDoc, collection, addDoc, serverTimestamp, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { Save, Settings as SettingsIcon, Crown, CheckCircle, CreditCard, Shield } from 'lucide-react';
import { getEffectivePlan, getTrialDaysRemaining, PLAN_LABELS, PLAN_FEATURES, PREMIUM_PRICE, PREMIUM_PRICE_LABEL } from '../../lib/subscription';
import { initializeRazorpayPayment, PLATFORM_RAZORPAY_KEY } from '../../lib/razorpay';
import { CURRENCY_OPTIONS, normalizeImageUrl } from '../../lib/utils';

export default function Settings() {
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    currency: '₹',
    taxRate: 0,
    upiId: '',
    upiQrUrl: '',
    razorpayKeyId: '',
    staffPin: ''
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');
  // Full restaurant record (incl. plan fields) — formData only holds editable fields.
  const [planRecord, setPlanRecord] = useState(null);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const showMsg = (text, type = 'info', autoClearMs = 0) => {
    setMessage(text);
    setMessageType(type);
    if (autoClearMs > 0) setTimeout(() => setMessage(''), autoClearMs);
  };

  useEffect(() => {
    if (!user) return;
    const fetchSettings = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'restaurants', user.uid));
        if (snap.exists()) {
          const data = snap.data();
          setFormData({
            name: data.name || '',
            phone: data.phone || '',
            currency: data.currency || '₹',
            taxRate: data.taxRate ?? 0,
            upiId: data.upiId || '',
            upiQrUrl: data.upiQrUrl || '',
            razorpayKeyId: data.razorpayKeyId || '',
            staffPin: data.staffPin || ''
          });
          setPlanRecord({ plan: data.plan, trialEndsAt: data.trialEndsAt });
        }
      } catch (err) {
        console.error('Failed to load settings:', err);
        showMsg('Failed to load settings. Please refresh.', 'error');
      }
      setLoading(false);
    };
    fetchSettings();
  }, [user]);

  // Listen for recent payment records (bounded to last 20)
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'restaurants', user.uid, 'payments'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    return onSnapshot(q,
      snap => setPaymentRequests(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      err => console.error('Payments snapshot error:', err)
    );
  }, [user]);

  // Razorpay ONLY — no manual UPI self-approval.
  // Records payment as 'pending_verification'; trusted backend webhook/Admin SDK
  // verifies the Razorpay signature and activates `plan: 'paid'`.
  const handleRazorpayUpgrade = async () => {
    if (!user) return;
    setSubmittingPayment(true);
    setMessage('');
    try {
      await initializeRazorpayPayment({
        amount: PREMIUM_PRICE,
        currency: 'INR',
        name: 'QResto Premium',
        description: '1-Year Premium SaaS Subscription',
        key: PLATFORM_RAZORPAY_KEY,
        prefill: {
          name: formData.name || user.displayName || '',
          email: user.email || '',
          contact: formData.phone || ''
        },
        onSuccess: async (res) => {
          const paymentId = res?.razorpay_payment_id || '';
          if (!paymentId) {
            showMsg('Payment completed but no Razorpay Payment ID was returned. Please contact support.', 'error');
            setSubmittingPayment(false);
            return;
          }
          try {
            await addDoc(collection(db, 'restaurants', user.uid, 'payments'), {
              paymentId,
              method: 'Razorpay',
              amount: PREMIUM_PRICE,
              currency: 'INR',
              status: 'pending_verification',
              createdAt: serverTimestamp(),
            });
            showMsg(
              `Razorpay payment recorded (ID: ${paymentId}). Your Premium plan will activate automatically once payment verification completes.`,
              'success'
            );
          } catch (dbErr) {
            console.error('Firestore payment log error after Razorpay payment:', dbErr);
            showMsg(
              `Payment succeeded (ID: ${paymentId}), but we could not log it automatically. Please contact support with this ID.`,
              'error'
            );
          } finally {
            setSubmittingPayment(false);
          }
        },
        onFailure: (err) => {
          setSubmittingPayment(false);
          if (err?.dismissed) {
            showMsg('Razorpay payment window closed.', 'info', 4000);
          } else {
            console.error('Razorpay failure error:', err);
            showMsg(`Payment failed: ${err?.description || err?.message || 'Transaction could not be completed.'}`, 'error');
          }
        }
      });
    } catch (err) {
      console.error('Razorpay Upgrade Error:', err);
      setSubmittingPayment(false);
      showMsg('Failed to open Razorpay checkout modal.', 'error');
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'taxRate') {
      const parsed = value === '' ? 0 : Number(value);
      const clamped = Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 0;
      setFormData(prev => ({ ...prev, taxRate: clamped }));
      return;
    }
    if (name === 'staffPin') {
      setFormData(prev => ({ ...prev, staffPin: value.replace(/\D/g, '').slice(0, 4) }));
      return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!user) return;
    if (formData.staffPin && !/^\d{4}$/.test(formData.staffPin)) {
      showMsg('Staff Security PIN must be exactly 4 digits.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        currency: formData.currency,
        taxRate: Math.min(100, Math.max(0, Number(formData.taxRate) || 0)),
        upiId: formData.upiId.trim(),
        upiQrUrl: normalizeImageUrl(formData.upiQrUrl),
        razorpayKeyId: formData.razorpayKeyId.trim(),
        staffPin: formData.staffPin,
      };
      await updateDoc(doc(db, 'restaurants', user.uid), payload);
      setFormData(prev => ({ ...prev, ...payload }));
      showMsg('Settings saved successfully!', 'success', 3000);
    } catch (err) {
      console.error('Save settings error:', err);
      showMsg('Error saving settings. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const effectivePlan = getEffectivePlan(planRecord || {});
  const trialDaysLeft = getTrialDaysRemaining(planRecord);

  const messageStyles = messageType === 'error'
    ? { bg: 'rgba(255, 71, 87, 0.12)', color: '#ff4757', border: 'rgba(255, 71, 87, 0.35)' }
    : messageType === 'success'
      ? { bg: 'rgba(20, 184, 166, 0.14)', color: '#14b8a6', border: 'rgba(20, 184, 166, 0.35)' }
      : { bg: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: 'rgba(245, 158, 11, 0.3)' };

  return (
    <AdminLayout restaurantName={formData.name}>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontSize: '1.9rem', fontWeight: '800', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <SettingsIcon size={22} /> Settings
        </h1>
        <p style={{ color: 'var(--text-muted)' }}>Manage your restaurant details, Razorpay payments, and staff access.</p>
      </div>

      {message && (
        <div style={{ background: messageStyles.bg, color: messageStyles.color, border: `1px solid ${messageStyles.border}`, padding: '14px 20px', borderRadius: '14px', marginBottom: '20px', fontWeight: '700', fontSize: '0.92rem' }}>
          {message}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>Loading settings...</div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'grid', gap: '24px', maxWidth: '800px' }}>

          {/* Plan & Subscription */}
          <div style={{ background: 'var(--surface)', padding: '24px', borderRadius: '20px', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Crown size={18} color={effectivePlan === 'free' ? 'var(--text-muted)' : '#f59e0b'} /> Subscription Plan
                </h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  {effectivePlan === 'paid'
                    ? 'You are on the Premium plan. All features are unlocked.'
                    : effectivePlan === 'trial'
                      ? `You are on a free trial (${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'} remaining).`
                      : 'Your trial has ended. Upgrade via Razorpay to unlock all features.'}
                </p>
              </div>
              <span style={{ padding: '6px 14px', borderRadius: '50px', fontSize: '0.82rem', fontWeight: '800', background: effectivePlan === 'paid' ? 'rgba(20,184,166,0.15)' : effectivePlan === 'trial' ? 'rgba(245,158,11,0.15)' : 'rgba(164,176,190,0.15)', color: effectivePlan === 'paid' ? '#14b8a6' : effectivePlan === 'trial' ? '#f59e0b' : 'var(--text-muted)' }}>
                {PLAN_LABELS[effectivePlan]?.label || 'Free'}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
              {(PLAN_FEATURES[effectivePlan] || []).map(f => (
                <div key={f} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  <CheckCircle size={15} color="#14b8a6" /> {f}
                </div>
              ))}
            </div>

            {effectivePlan !== 'paid' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button type="button" onClick={handleRazorpayUpgrade} disabled={submittingPayment}
                  style={{ padding: '14px 28px', background: 'linear-gradient(135deg, #d97706, #f59e0b)', border: 'none', borderRadius: '14px', color: '#060709', fontWeight: '800', fontSize: '0.95rem', cursor: submittingPayment ? 'not-allowed' : 'pointer', fontFamily: 'inherit', boxShadow: '0 6px 20px rgba(245,158,11,0.35)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                  <CreditCard size={18} /> {submittingPayment ? 'Processing Razorpay...' : `Upgrade via Razorpay — ${PREMIUM_PRICE_LABEL}`}
                </button>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  All subscriptions are processed exclusively via Razorpay and activated after server-side payment verification.
                </div>
              </div>
            )}

            {paymentRequests.length > 0 && (
              <div style={{ marginTop: '16px' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '8px' }}>Payment History</div>
                {paymentRequests.map(p => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', background: 'var(--bg-color)', borderRadius: '10px', marginBottom: '6px', fontSize: '0.85rem' }}>
                    <span style={{ fontWeight: '600' }}>
                      {p.method === 'Razorpay' ? `Razorpay ID: ${p.paymentId}` : `Ref: ${p.utr || p.paymentId || '—'}`}
                    </span>
                    <span style={{ marginLeft: 'auto', padding: '3px 10px', borderRadius: '50px', fontSize: '0.75rem', fontWeight: '700', background: p.status === 'approved' ? 'rgba(20,184,166,0.15)' : 'rgba(245,158,11,0.15)', color: p.status === 'approved' ? '#14b8a6' : '#f59e0b' }}>
                      {p.status === 'approved' ? 'Verified' : 'Pending Verification'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* General Settings */}
          <div style={{ background: 'var(--surface)', padding: '24px', borderRadius: '20px', border: '1px solid var(--border)' }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '20px' }}>General Information</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }} className="grid-responsive">
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Restaurant Name</label>
                <input className="input-field" name="name" value={formData.name} onChange={handleChange} required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Contact Phone</label>
                <input className="input-field" name="phone" value={formData.phone} onChange={handleChange} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Currency</label>
                <select className="input-field" name="currency" value={formData.currency} onChange={handleChange}>
                  {CURRENCY_OPTIONS.map(c => (
                    <option key={c.code} value={c.symbol}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Tax Rate (%)</label>
                <input className="input-field" type="number" min="0" max="100" step="0.1" name="taxRate" value={formData.taxRate} onChange={handleChange} />
              </div>
            </div>
          </div>

          {/* Guest Payment Settings */}
          <div style={{ background: 'var(--surface)', padding: '24px', borderRadius: '20px', border: '1px solid var(--border)' }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CreditCard size={18} color="#f59e0b" /> Guest Table Payment Settings
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Connect your own Razorpay merchant account so guest online payments go directly to your bank account.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Your Restaurant Razorpay Key ID</label>
                <input className="input-field" name="razorpayKeyId" value={formData.razorpayKeyId} onChange={handleChange} placeholder="rzp_live_xxxxxxxxxxxxxx" />
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                  Required to enable online Card / UPI / NetBanking checkout for guests. Leave blank to hide online checkout.
                </div>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>Restaurant UPI ID / VPA (optional)</label>
                <input className="input-field" name="upiId" value={formData.upiId} onChange={handleChange} placeholder="yourrestaurant@upi" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-muted)' }}>UPI QR Image URL (optional)</label>
                <input className="input-field" name="upiQrUrl" value={formData.upiQrUrl} onChange={handleChange} placeholder="https://example.com/my-upi-qr.png" />
              </div>
            </div>
          </div>

          {/* Staff Access PIN */}
          <div style={{ background: 'var(--surface)', padding: '24px', borderRadius: '20px', border: '1px solid var(--border)' }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shield size={18} color="#14b8a6" /> Staff Security PIN
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Set an exact 4-digit numeric PIN required for waiters to access the staff portal.
            </p>
            <div style={{ maxWidth: '300px' }}>
              <input
                className="input-field"
                name="staffPin"
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={formData.staffPin}
                onChange={handleChange}
                placeholder="1234"
                style={{ letterSpacing: '4px' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={saving} className="btn-primary" style={{ padding: '14px 36px', fontSize: '0.98rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

        </form>
      )}
    </AdminLayout>
  );
}
