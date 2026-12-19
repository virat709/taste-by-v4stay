import { useEffect, useState, useRef } from 'react';
import { AdminLayout } from './Dashboard';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import {
  collection, onSnapshot, addDoc, deleteDoc, updateDoc,
  doc, serverTimestamp, query, orderBy
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { Plus, Trash2, Download, QrCode, Copy, Check, RefreshCw, ShieldCheck } from 'lucide-react';
import { generateTableToken } from '../../lib/utils';

const THEMES = [
  {
    id: 'poster',
    name: 'Royal Smarter Dining (Poster)',
    bg: ['#090c15', '#0f1422', '#080a11'],
    border: '#f59e0b',
    borderSoft: 'rgba(245, 158, 11, 0.35)',
    text: '#ffffff',
    subText: 'rgba(255,255,255,0.68)',
    accent: '#fcd34d',
    accentSolid: '#d97706',
    pillBg: '#0f1422',
    pillText: '#f59e0b',
    cardBg: '#ffffff',
    cardText: '#060709',
  },
  {
    id: 'luxury',
    name: 'Dark Obsidian Luxury',
    bg: ['#050507', '#111116', '#050507'],
    border: '#d97706',
    borderSoft: 'rgba(217, 119, 6, 0.4)',
    text: '#fef3c7',
    subText: 'rgba(254, 243, 199, 0.65)',
    accent: '#fbbf24',
    accentSolid: '#b45309',
    pillBg: '#18181b',
    pillText: '#fbbf24',
    cardBg: '#ffffff',
    cardText: '#09090b',
  },
  {
    id: 'pristine',
    name: 'Pristine White',
    bg: ['#ffffff', '#f8fafc', '#eef2f6'],
    border: '#0f766e',
    borderSoft: 'rgba(15, 118, 110, 0.35)',
    text: '#0f172a',
    subText: '#475569',
    accent: '#0f766e',
    accentSolid: '#0f766e',
    pillBg: '#0f172a',
    pillText: '#5eead4',
    cardBg: '#ffffff',
    cardText: '#0f172a',
  }
];

function svgToBase64(svgData) {
  const bytes = new TextEncoder().encode(svgData);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export default function TableManager() {
  const { user } = useAuth();
  const [tables, setTables] = useState([]);
  const [restaurantName, setRestaurantName] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedTheme, setSelectedTheme] = useState(THEMES[0]);
  const baseUrl = window.location.origin;
  const tablesRef = useRef(tables);
  const migratedIdsRef = useRef(new Set());

  useEffect(() => {
    tablesRef.current = tables;
  }, [tables]);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'restaurants', user.uid, 'tables'), orderBy('createdAt'));
    const unsubTables = onSnapshot(q, snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setTables(list);

      // Automatically assign encrypted tokens to any legacy tables missing one
      list.forEach(t => {
        if (!t.tableToken && !migratedIdsRef.current.has(t.id)) {
          migratedIdsRef.current.add(t.id);
          updateDoc(doc(db, 'restaurants', user.uid, 'tables', t.id), {
            tableToken: generateTableToken(),
            tokenUpdatedAt: serverTimestamp(),
          }).catch(err => {
            migratedIdsRef.current.delete(t.id);
            console.error('Backfill table token failed:', err);
          });
        }
      });
    }, err => {
      console.error('Tables snapshot error:', err);
      setError('Could not load tables. Please refresh.');
    });

    const unsubRest = onSnapshot(doc(db, 'restaurants', user.uid), snap => {
      if (snap.exists()) setRestaurantName(snap.data().restaurantName || snap.data().name || 'Our Restaurant');
    });

    return () => {
      unsubTables();
      unsubRest();
    };
  }, [user]);

  const addTable = async () => {
    if (!user || loading) return;
    const num = tableNumber.trim();
    if (!num) return;
    const current = tablesRef.current;
    if (current.find(t => String(t.number) === num)) {
      setError(`Table "${num}" already exists.`);
      return;
    }
    setError('');
    setLoading(true);
    try {
      await addDoc(collection(db, 'restaurants', user.uid, 'tables'), {
        number: num,
        tableToken: generateTableToken(),
        createdAt: serverTimestamp(),
      });
      setTableNumber('');
    } catch (err) {
      console.error('Add table failed:', err);
      setError('Failed to add table. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const addBulkTables = async (count) => {
    if (!user || loading) return;
    setError('');
    setLoading(true);
    try {
      const existingNums = new Set(tablesRef.current.map(t => String(t.number)));
      let nextNum = 1;
      let added = 0;
      while (added < count) {
        const candidate = String(nextNum);
        nextNum += 1;
        if (existingNums.has(candidate)) continue;
        await addDoc(collection(db, 'restaurants', user.uid, 'tables'), {
          number: candidate,
          tableToken: generateTableToken(),
          createdAt: serverTimestamp(),
        });
        existingNums.add(candidate);
        added += 1;
      }
    } catch (err) {
      console.error('Bulk add tables failed:', err);
      setError('Could not add all tables. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const regenerateToken = async (table) => {
    if (!user) return;
    if (!window.confirm(`Regenerate the secure QR token for Table ${table.number}? The old printed QR code will stop working immediately.`)) {
      return;
    }
    try {
      await updateDoc(doc(db, 'restaurants', user.uid, 'tables', table.id), {
        tableToken: generateTableToken(),
        tokenUpdatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Regenerate token failed:', err);
      setError('Failed to regenerate QR token.');
    }
  };

  const deleteTable = async (id) => {
    if (!user) return;
    if (!window.confirm('Remove this table?')) return;
    try {
      await deleteDoc(doc(db, 'restaurants', user.uid, 'tables', id));
    } catch (err) {
      console.error('Delete table failed:', err);
      setError('Failed to remove table.');
    }
  };

  if (!user) return null;

  return (
    <AdminLayout restaurantName={restaurantName}>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontSize: '1.9rem', fontWeight: '800', marginBottom: '4px' }}>Tables & QR Standees</h1>
        <p style={{ color: 'var(--text-muted)' }}>
          Every table gets a unique encrypted QR token so guests cannot guess or spoof other table URLs.
        </p>
      </div>

      {error && (
        <div style={{ background: 'rgba(255,71,87,0.12)', border: '1px solid rgba(255,71,87,0.35)', color: '#ff4757', padding: '12px 16px', borderRadius: '12px', marginBottom: '20px', fontWeight: '600', fontSize: '0.88rem' }}>
          {error}
        </div>
      )}

      {/* Add Table Panel */}
      <div style={{ background: 'var(--surface)', borderRadius: '20px', border: '1px solid var(--border)', padding: '24px', marginBottom: '28px' }}>
        <h3 style={{ fontWeight: '700', marginBottom: '16px' }}>Add a Table</h3>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: '180px' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: '600', display: 'block', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Table Number / Name</label>
            <input className="input-field" placeholder='e.g. 1, VIP, Terrace, Bar'
              value={tableNumber} onChange={e => setTableNumber(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addTable()} />
          </div>
          <button className="btn-primary" onClick={addTable} disabled={loading} style={{ alignSelf: 'flex-end' }}>
            <Plus size={16} /> {loading ? 'Adding...' : 'Add Table'}
          </button>
        </div>

        {/* Bulk add shortcuts */}
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>Quick add:</span>
          {[5, 10, 20].map(n => (
            <button key={n} onClick={() => addBulkTables(n)} disabled={loading}
              style={{ background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '8px', padding: '6px 14px', cursor: loading ? 'not-allowed' : 'pointer', fontSize: '0.85rem', fontWeight: '600', fontFamily: 'inherit', color: 'var(--text-muted)' }}>
              +{n} tables
            </button>
          ))}
        </div>
      </div>

      {/* Theme Selector */}
      <div style={{ background: 'var(--surface)', borderRadius: '20px', border: '1px solid var(--border)', padding: '24px', marginBottom: '28px' }}>
        <h3 style={{ fontWeight: '700', marginBottom: '16px' }}>QR Standee Design Theme</h3>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          {THEMES.map(t => (
            <button
              key={t.id}
              onClick={() => setSelectedTheme(t)}
              style={{
                background: t.bg[0],
                color: t.text,
                border: selectedTheme.id === t.id ? `2px solid ${t.accent}` : '2px solid rgba(148,163,184,0.25)',
                borderRadius: '12px',
                padding: '10px 16px',
                cursor: 'pointer',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: selectedTheme.id === t.id ? `0 4px 12px ${t.accent}40` : 'none',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ width: 14, height: 14, borderRadius: '50%', background: t.accent }} />
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* Tables Grid */}
      {tables.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 24px', color: 'var(--text-muted)', background: 'var(--surface)', borderRadius: '20px', border: '1px dashed var(--border)' }}>
          <QrCode size={48} style={{ marginBottom: '16px', opacity: 0.2 }} />
          <h3 style={{ marginBottom: '8px', color: 'var(--text-main)', fontWeight: '600' }}>No tables yet</h3>
          <p>Add a table number above to generate its unique encrypted QR code poster.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '24px' }}>
          {tables.map(table => (
            <TableCard
              key={table.id}
              table={table}
              userId={user.uid}
              baseUrl={baseUrl}
              restaurantName={restaurantName}
              theme={selectedTheme}
              onDelete={() => deleteTable(table.id)}
              onRegenerate={() => regenerateToken(table)}
            />
          ))}
        </div>
      )}
    </AdminLayout>
  );
}

function TableCard({ table, userId, baseUrl, restaurantName, theme, onDelete, onRegenerate }) {
  const token = table.tableToken;
  const qrUrl = token
    ? `${baseUrl}/menu/${userId}/t/${encodeURIComponent(token)}`
    : `${baseUrl}/menu/${userId}/${encodeURIComponent(table.number)}`;
  const svgRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = qrUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadQR = () => {
    const svg = svgRef.current?.querySelector('svg');
    if (!svg) return;

    const canvasW = 800;
    const canvasH = 1250;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW * 2;
    canvas.height = canvasH * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);

    // 1. Theme Background Gradient
    const bgGradient = ctx.createLinearGradient(0, 0, 0, canvasH);
    bgGradient.addColorStop(0, theme.bg[0]);
    bgGradient.addColorStop(0.5, theme.bg[1]);
    bgGradient.addColorStop(1, theme.bg[2]);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // 2. Double Border Framing Lines
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, canvasW - 40, canvasH - 40);
    ctx.strokeStyle = theme.borderSoft;
    ctx.lineWidth = 1;
    ctx.strokeRect(28, 28, canvasW - 56, canvasH - 56);

    const loadLogo = () => new Promise(resolve => {
      const logo = new Image();
      logo.crossOrigin = 'Anonymous';
      logo.onload = () => resolve(logo);
      logo.onerror = () => resolve(null);
      logo.src = '/logo.png';
    });

    const drawRest = async () => {
      const logo = await loadLogo();

      const logoCenterY = 65;
      if (logo) {
        const logoR = 30;
        ctx.save();
        ctx.beginPath();
        ctx.arc(canvasW / 2, logoCenterY, logoR + 4, 0, Math.PI * 2);
        ctx.fillStyle = theme.border;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(canvasW / 2, logoCenterY, logoR, 0, Math.PI * 2);
        ctx.fillStyle = theme.bg[0];
        ctx.fill();
        ctx.clip();
        ctx.drawImage(logo, canvasW / 2 - logoR, logoCenterY - logoR, logoR * 2, logoR * 2);
        ctx.restore();
      }

      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(canvasW / 2 - 140, logoCenterY);
      ctx.lineTo(canvasW / 2 - 48, logoCenterY);
      ctx.moveTo(canvasW / 2 + 48, logoCenterY);
      ctx.lineTo(canvasW / 2 + 140, logoCenterY);
      ctx.stroke();

      // Restaurant Name / Welcome Header
      ctx.fillStyle = theme.text;
      ctx.font = '900 38px Outfit, sans-serif';
      ctx.textAlign = 'center';
      const displayName = (restaurantName || 'WELCOME').slice(0, 26).toUpperCase();
      ctx.fillText(displayName, canvasW / 2, 138);

      ctx.fillStyle = theme.accent;
      ctx.font = '800 17px Outfit, sans-serif';
      ctx.fillText('TO A SMARTER DINING EXPERIENCE', canvasW / 2, 168);

      // Feature Pill
      const topPillW = 540;
      const topPillH = 38;
      const topPillX = (canvasW - topPillW) / 2;
      const topPillY = 186;
      ctx.fillStyle = `${theme.border}1F`;
      ctx.strokeStyle = theme.borderSoft;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(topPillX, topPillY, topPillW, topPillH, 19);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.font = '800 13.5px Outfit, sans-serif';
      ctx.fillText('SCAN THE CODE   •   EXPLORE MENU   •   ORDER FAVORITES', canvasW / 2, topPillY + 24);

      // Main QR Card
      const cardW = 560;
      const cardH = 680;
      const cardX = (canvasW - cardW) / 2;
      const cardY = 238;
      ctx.fillStyle = theme.cardBg;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 36);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 18;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if (theme.id === 'pristine') {
        ctx.strokeStyle = theme.borderSoft;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Banner Inside Card
      const bannerW = 380;
      const bannerH = 48;
      const bannerX = (canvasW - bannerW) / 2;
      const bannerY = cardY + 30;
      ctx.fillStyle = theme.accentSolid;
      ctx.beginPath();
      ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 24);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px Outfit, sans-serif';
      ctx.fillText('SCAN THIS FOR', canvasW / 2, bannerY + 30);

      ctx.fillStyle = theme.cardText;
      ctx.font = '900 58px Outfit, sans-serif';
      ctx.fillText('MENU', canvasW / 2, cardY + 135);

      ctx.fillStyle = theme.border;
      ctx.font = '800 15px Outfit, sans-serif';
      ctx.fillText('• CONTACTLESS FAST EASY •', canvasW / 2, cardY + 164);

      const qrSize = 360;
      const qrX = (canvasW - qrSize) / 2;
      const qrY = cardY + 185;
      const svgData = new XMLSerializer().serializeToString(svg);
      const img = new Image();

      img.onerror = () => console.error('Failed to render QR SVG into canvas');
      img.onload = () => {
        ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

        // Table Pill
        const pillW = 340;
        const pillH = 56;
        const pillX = (canvasW - pillW) / 2;
        const pillY = cardY + cardH - 74;
        ctx.fillStyle = theme.pillBg;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 28);
        ctx.fill();

        ctx.fillStyle = theme.pillText;
        ctx.font = '900 26px Outfit, sans-serif';
        ctx.fillText(`— TABLE ${table.number} —`, canvasW / 2, pillY + 37);

        // Bottom Trust Badges
        const botBadgesY = cardY + cardH + 48;
        const badgeSpacing = 210;
        const startX = canvasW / 2 - badgeSpacing;
        const bottomPoints = [
          { label: 'SAFE', title: '100% SAFE', sub: 'Contactless' },
          { label: 'IN', title: 'MADE IN INDIA', sub: 'Hospitality' },
          { label: 'ECO', title: 'PAPERLESS', sub: 'Eco-Friendly' }
        ];

        bottomPoints.forEach((p, idx) => {
          const bx = startX + idx * badgeSpacing;
          ctx.fillStyle = `${theme.border}1F`;
          ctx.strokeStyle = theme.border;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(bx, botBadgesY, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = theme.accent;
          ctx.font = '800 11px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.label, bx, botBadgesY + 4);

          ctx.fillStyle = theme.text;
          ctx.font = '800 13px Outfit, sans-serif';
          ctx.fillText(p.title, bx, botBadgesY + 38);

          ctx.fillStyle = theme.subText;
          ctx.font = '500 11px Outfit, sans-serif';
          ctx.fillText(p.sub, bx, botBadgesY + 52);
        });

        const footerY = canvasH - 118;
        ctx.textAlign = 'center';
        ctx.fillStyle = theme.accent;
        ctx.font = 'italic 700 26px Cinzel, serif';
        ctx.fillText('Thank You!', canvasW / 2, footerY);

        ctx.fillStyle = theme.text;
        ctx.font = '800 15px Outfit, sans-serif';
        ctx.fillText('ENJOY YOUR MEAL', canvasW / 2, footerY + 28);

        const powW = 250;
        const powH = 38;
        const powX = (canvasW - powW) / 2;
        const powY = canvasH - 58;
        ctx.fillStyle = theme.accentSolid;
        ctx.beginPath();
        ctx.roundRect(powX, powY, powW, powH, 19);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13px Outfit, sans-serif';
        ctx.fillText('POWERED BY QRESTO', canvasW / 2, powY + 24);

        const link = document.createElement('a');
        link.download = `QResto-Table-${table.number}-${theme.id}-Standee.png`;
        link.href = canvas.toDataURL('image/png', 1.0);
        link.click();
      };

      img.src = `data:image/svg+xml;base64,${svgToBase64(svgData)}`;
    };

    drawRest();
  };

  return (
    <div style={{
      background: `linear-gradient(160deg, ${theme.bg[0]}, ${theme.bg[1]})`,
      borderRadius: '20px',
      border: `1.5px solid ${theme.border}`,
      padding: '24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '14px',
      color: theme.text,
    }}>
      {/* Header */}
      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <h3 style={{ fontWeight: '800', fontSize: '1.1rem', color: theme.text }}>
          Table <span style={{ color: theme.accent }}>{table.number}</span>
        </h3>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button onClick={onRegenerate} title="Regenerate encrypted QR token"
            style={{ background: `${theme.border}22`, border: 'none', borderRadius: '8px', padding: '6px', cursor: 'pointer', color: theme.accent, display: 'flex' }}>
            <RefreshCw size={14} />
          </button>
          <button onClick={onDelete} title="Delete table"
            style={{ background: 'rgba(239,68,68,0.12)', border: 'none', borderRadius: '8px', padding: '6px', cursor: 'pointer', color: '#ef4444', display: 'flex' }}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {token && (
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.7rem', fontWeight: '700', color: theme.accent }}>
          <ShieldCheck size={12} /> Encrypted Token Active
        </div>
      )}

      {/* QR Code */}
      <div ref={svgRef} style={{ background: 'white', padding: '16px', borderRadius: '16px', boxShadow: '0 4px 20px rgba(0,0,0,0.15)' }}>
        <QRCodeSVG
          value={qrUrl}
          size={180}
          fgColor="#060709"
          bgColor="#ffffff"
          level="M"
        />
      </div>

      {/* URL */}
      <div style={{ width: '100%', display: 'flex', gap: '8px' }}>
        <div style={{ flex: 1, background: 'rgba(0,0,0,0.2)', borderRadius: '10px', padding: '8px 12px', fontSize: '0.72rem', color: theme.subText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {qrUrl}
        </div>
        <button onClick={copyLink} style={{ background: copied ? 'rgba(20,184,166,0.2)' : 'rgba(0,0,0,0.2)', border: 'none', borderRadius: '10px', padding: '8px 10px', cursor: 'pointer', color: copied ? '#14b8a6' : theme.subText, display: 'flex', flexShrink: 0 }}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>

      {/* Actions */}
      <button className="btn-primary" style={{ width: '100%', fontSize: '0.9rem', padding: '12px' }} onClick={downloadQR}>
        <Download size={15} /> Download Standee Poster
      </button>
    </div>
  );
}
