import { useState, useEffect } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import Layout from '../src/components/layout/Layout';
import { useCart } from '../src/context/CartContext';
import styles from '../src/styles/checkout.module.css';
import { auth, db } from '../src/lib/firebase';
import {
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import * as fpixel from '../src/lib/fpixel';
import TaxInvoiceModal from '../src/components/ui/TaxInvoiceModal';
import { FileText, ArrowRight, X, LockKey, CheckCircle, PhoneCall, WarningCircle } from '@phosphor-icons/react';

export default function CheckoutPage() {
  const { items, total, clearCart } = useCart();
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [placedOrderInfo, setPlacedOrderInfo] = useState(null);
  const [user, setUser] = useState(null);
  const [pincodeStatus, setPincodeStatus] = useState(null);
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showPhoneConfirmModal, setShowPhoneConfirmModal] = useState(false);
  const [confirmPhone, setConfirmPhone] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  // Track InitiateCheckout Meta Event when checkout loads with items
  useEffect(() => {
    if (items.length > 0) {
      fpixel.event('InitiateCheckout', {
        num_items: items.length,
        value: total,
        currency: 'INR',
      });
    }
  }, [items.length]);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
  });

  // Auto-lookup city & state when a 6-digit Indian pincode is entered
  useEffect(() => {
    // Restore saved form draft if exists
    try {
      const saved = sessionStorage.getItem('amata_checkout_form');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setForm((prev) => ({ ...prev, ...parsed }));
          if (parsed.confirmPhone) {
            setConfirmPhone(parsed.confirmPhone);
          } else if (parsed.phone) {
            setConfirmPhone(parsed.phone);
          }
        }
      }
    } catch (e) {
      // ignore
    }
  }, []);

  // Auto-lookup city & state when a 6-digit Indian pincode is entered
  useEffect(() => {
    const cleanPin = form.pincode.trim().replace(/\D/g, '');
    if (cleanPin.length === 6) {
      let isMounted = true;
      setPincodeStatus('Looking up pincode...');
      fetch(`https://api.postalpincode.in/pincode/${cleanPin}`)
        .then((res) => res.json())
        .then((data) => {
          if (!isMounted) return;
          if (data && data[0] && data[0].Status === 'Success' && data[0].PostOffice?.length > 0) {
            const po = data[0].PostOffice[0];
            const detectedCity = po.District || po.Block || po.Name;
            const detectedState = po.State;
            setForm((prev) => {
              const updated = {
                ...prev,
                city: detectedCity || prev.city,
                state: detectedState || prev.state,
              };
              try { sessionStorage.setItem('amata_checkout_form', JSON.stringify({ ...updated, confirmPhone })); } catch (e) {}
              return updated;
            });
            setPincodeStatus(`✓ Auto-filled: ${detectedCity}, ${detectedState}`);
          } else {
            setPincodeStatus(null);
          }
        })
        .catch(() => {
          if (isMounted) setPincodeStatus(null);
        });
      return () => {
        isMounted = false;
      };
    } else {
      setPincodeStatus(null);
    }
  }, [form.pincode, confirmPhone]);

  // Fetch user profile if logged in to pre-fill shipping address
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            if (data.phone) {
              setConfirmPhone(data.phone);
            }
            setForm((prev) => {
              const updated = {
                ...prev,
                name: data.name || currentUser.displayName || prev.name,
                phone: data.phone || currentUser.phoneNumber || prev.phone,
                email: data.email || currentUser.email || prev.email,
                address: data.address || prev.address,
                city: data.city || prev.city,
                state: data.state || prev.state,
                pincode: data.pincode || prev.pincode,
                country: 'India',
              };
              try { sessionStorage.setItem('amata_checkout_form', JSON.stringify({ ...updated, confirmPhone: data.phone || prev.phone })); } catch (e) {}
              return updated;
            });
          } else {
            setForm((prev) => {
              const updated = {
                ...prev,
                name: currentUser.displayName || prev.name,
                email: currentUser.email || prev.email,
                phone: currentUser.phoneNumber || prev.phone,
              };
              if (currentUser.phoneNumber) {
                setConfirmPhone(currentUser.phoneNumber);
              }
              try { sessionStorage.setItem('amata_checkout_form', JSON.stringify({ ...updated, confirmPhone })); } catch (e) {}
              return updated;
            });
          }
        } catch (err) {
          console.error('Error fetching user profile:', err);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  function handleFormChange(e) {
    const { name, value } = e.target;
    setForm((prev) => {
      const updated = { ...prev, [name]: value };
      try {
        sessionStorage.setItem('amata_checkout_form', JSON.stringify({ ...updated, confirmPhone }));
      } catch (err) {}
      return updated;
    });
  }

  function sanitizePhone(val) {
    if (!val) return '';
    let cleaned = val.toString().replace(/[\s\-\(\)\.]/g, '');
    if (cleaned.startsWith('+91')) cleaned = cleaned.slice(3);
    else if (cleaned.startsWith('91') && cleaned.length === 12) cleaned = cleaned.slice(2);
    else if (cleaned.startsWith('0') && cleaned.length === 11) cleaned = cleaned.slice(1);
    return cleaned;
  }

  function getPhoneFeedback(val) {
    const cleaned = sanitizePhone(val);
    if (!cleaned) return null;
    if (!/^\d+$/.test(cleaned)) return { valid: false, msg: 'Only digits allowed' };
    if (!/^[6-9]/.test(cleaned)) return { valid: false, msg: 'Indian mobile numbers start with 6, 7, 8, or 9' };
    if (cleaned.length < 10) return { valid: false, msg: `${cleaned.length}/10 digits entered` };
    if (cleaned.length > 10) return { valid: false, msg: 'More than 10 digits entered' };
    return { valid: true, msg: '✓ Valid 10-digit mobile number' };
  }

  function getConfirmFeedback(primary, confirm) {
    const cleanPrimary = sanitizePhone(primary);
    const cleanConfirm = sanitizePhone(confirm);
    if (!cleanConfirm) return null;
    if (cleanConfirm !== cleanPrimary) {
      return { valid: false, msg: '⚠️ Numbers do not match' };
    }
    if (!/^[6-9]\d{9}$/.test(cleanConfirm)) {
      return { valid: false, msg: 'Incomplete or invalid number' };
    }
    return { valid: true, msg: '✓ Contact numbers match' };
  }

  const phoneFeedback = getPhoneFeedback(form.phone);
  const confirmFeedback = getConfirmFeedback(form.phone, confirmPhone);

  async function handleGoogleSignIn() {
    setAuthLoading(true);
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      const res = await signInWithPopup(auth, provider);
      if (res && res.user) {
        setShowAuthModal(false);
      }
    } catch (err) {
      console.error('Google Sign-in error:', err);
      setAuthError(err.message || 'Failed to sign in with Google');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleEmailAuth(e) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      if (isSignUp) {
        await createUserWithEmailAndPassword(auth, authEmail, authPassword);
      } else {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
      }
      setShowAuthModal(false);
    } catch (err) {
      console.error('Email Auth Error:', err);
      setAuthError(err.message || 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  }

  async function saveProfile() {
    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid), form, { merge: true });
      } catch (err) {
        console.error('Error saving user profile:', err);
      }
    }
  }

  async function handleProceedToPayment(e) {
    if (e && e.preventDefault) e.preventDefault();

    if (!form.name || !form.phone || !confirmPhone || !form.email || !form.address || !form.city || !form.state || !form.pincode) {
      alert('Please fill in all required shipping address fields.');
      return;
    }

    const cleanPrimary = sanitizePhone(form.phone);
    const cleanConfirm = sanitizePhone(confirmPhone);

    if (!/^[6-9]\d{9}$/.test(cleanPrimary)) {
      alert('Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).');
      return;
    }

    if (cleanPrimary !== cleanConfirm) {
      alert('The contact numbers entered do not match. Please re-enter your mobile number accurately to avoid delivery failure.');
      return;
    }

    // Require authentication before placing order
    if (!user) {
      setShowAuthModal(true);
      return;
    }

    // Open Phone Confirmation Dialog to give customer final verification
    setShowPhoneConfirmModal(true);
  }

  async function handleFinalConfirmAndPay() {
    setShowPhoneConfirmModal(false);
    const cleanPrimary = sanitizePhone(form.phone);
    const updatedForm = { ...form, phone: cleanPrimary };

    setLoading(true);
    try {
      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid), updatedForm, { merge: true });
        } catch (err) {
          console.error('Error saving user profile:', err);
        }
      }

      // 1. Create order on server with verified auth token
      const token = await user.getIdToken();
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      };

      const res = await fetch('/api/payment/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items,
          address: updatedForm,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to initialize order.');
        setLoading(false);
        return;
      }

      // 2. Open Razorpay Checkout modal
      if (window.Razorpay) {
        const options = {
          key: data.key_id,
          amount: data.amount,
          currency: data.currency,
          name: 'Amata Brew',
          description: 'Moroheiya Prebiotic Tea Infusion',
          order_id: data.razorpayOrderId,
          prefill: {
            name: updatedForm.name,
            email: updatedForm.email,
            contact: cleanPrimary,
          },
          theme: {
            color: '#b7b198',
          },
          handler: async function (response) {
            setLoading(true);
            try {
              // 3. Verify payment server-side
              const verifyRes = await fetch('/api/payment/verify-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_signature: response.razorpay_signature,
                  orderId: data.orderId,
                }),
              });

              const verifyData = await verifyRes.json();

              if (verifyRes.ok && verifyData.success) {
                // Track Meta Pixel Purchase Event
                fpixel.event('Purchase', {
                  value: data.amount / 100,
                  currency: 'INR',
                  order_id: data.orderId,
                });

                setPlacedOrderInfo({
                  orderId: data.orderId,
                  delhiveryAwb: verifyData.delhiveryAwb,
                  email: updatedForm.email,
                  total: data.amount / 100,
                  order: {
                    orderId: data.orderId,
                    amount: data.amount / 100,
                    taxableAmount: data.taxableAmount,
                    gstAmount: data.gstAmount,
                    cgst: data.cgst,
                    sgst: data.sgst,
                    igst: data.igst,
                    taxType: data.taxType,
                    hsnCode: '0902',
                    gstRate: 5,
                    invoiceNumber: data.invoiceNumber || `AMT-INV-${data.orderId.replace('AMT-', '')}`,
                    invoiceDate: new Date().toISOString(),
                    items,
                    address: updatedForm,
                    razorpayPaymentId: response.razorpay_payment_id,
                    delhiveryAwb: verifyData.delhiveryAwb,
                  }
                });
                clearCart();
                try { sessionStorage.removeItem('amata_checkout_form'); } catch (e) {}
              } else {
                alert(verifyData.error || 'Payment verification failed.');
              }
            } catch (err) {
              console.error('Verification error:', err);
              alert('Error verifying payment.');
            } finally {
              setLoading(false);
            }
          },
          modal: {
            ondismiss: function () {
              setLoading(false);
            },
          },
        };

        const rzp1 = new window.Razorpay(options);
        rzp1.on('payment.failed', function (response) {
          alert('Payment Failed: ' + response.error.description);
          setLoading(false);
        });
        rzp1.open();
      } else {
        alert('Razorpay Checkout SDK failed to load. Please refresh the page.');
        setLoading(false);
      }
    } catch (err) {
      console.error('Checkout error:', err);
      alert('An unexpected error occurred during checkout.');
      setLoading(false);
    }
  }

  if (items.length === 0 && !placedOrderInfo) {
    return (
      <Layout title="Amata | Checkout" hideFooter>
        <div className={styles.emptyState}>
          <h2 className="serif">Your satchel bag is empty.</h2>
          <p style={{ margin: '1rem 0 2rem 0', opacity: 0.8 }}>
            Add your preferred Moroheiya tea blends to proceed with checkout.
          </p>
          <Link href="/products" className="amata-btn">
            Explore the Blends
          </Link>
        </div>
      </Layout>
    );
  }

  if (placedOrderInfo) {
    return (
      <Layout title="Amata | Order Confirmed" hideFooter>
        <div className={styles.successState}>
          <div className={styles.successIcon}>茶</div>
          <h2 className="serif">Thank you! Your order has been placed.</h2>
          <p style={{ marginTop: '0.8rem', fontSize: '1.05rem', color: '#444' }}>
            Order Reference ID: <strong>{placedOrderInfo.orderId}</strong>
          </p>
          <p style={{ marginTop: '0.4rem', opacity: 0.8, fontSize: '0.92rem' }}>
            A confirmation invoice has been sent to <strong>{placedOrderInfo.email}</strong>.
          </p>
          {placedOrderInfo.delhiveryAwb && placedOrderInfo.delhiveryAwb !== 'pending_dispatch' && (
            <p style={{ marginTop: '0.2rem', fontSize: '0.88rem', color: '#2e7d32' }}>
              Delhivery Tracking AWB: <strong>{placedOrderInfo.delhiveryAwb}</strong>
            </p>
          )}

          <div style={{ margin: '2rem 0', display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setIsInvoiceOpen(true)}
              className="amata-btn amata-btn--sand"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <FileText size={18} />
              <span>View & Print GST Tax Invoice</span>
            </button>
            <Link
              href={`/track?id=${placedOrderInfo.orderId}`}
              className="amata-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <span>Track Delivery Live</span> ↗
            </Link>
            <Link href="/" className="amata-btn amata-btn--sand">
              Return to Storefront
            </Link>
          </div>
        </div>

        <TaxInvoiceModal
          isOpen={isInvoiceOpen}
          onClose={() => setIsInvoiceOpen(false)}
          order={placedOrderInfo.order}
        />
      </Layout>
    );
  }

  return (
    <Layout title="Amata | Direct Checkout" hideFooter>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <div className={styles.page}>
        <div className={styles.formCol}>
          <div className={styles.stepsBreadcrumb}>
            <span className={`${styles.breadcrumbStep} ${styles.breadcrumbActive}`}>
              1. Delivery Address & Payment
            </span>
          </div>

          {!user ? (
            <div style={{ background: '#fdfbf7', border: '1px solid #e8dec8', borderRadius: '10px', padding: '1.2rem 1.4rem', marginBottom: '2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.8rem' }}>
                <div>
                  <h4 className="serif" style={{ fontSize: '1.05rem', margin: 0, color: '#2a241f' }}>
                    Checkout Faster with 1-Click Google Sign-In
                  </h4>
                  <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.82rem', color: '#666' }}>
                    Link your order to track Delhivery dispatch & download your GST tax bill.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={authLoading}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    background: '#ffffff',
                    border: '1px solid rgba(0,0,0,0.15)',
                    borderRadius: '4px',
                    padding: '0.6rem 1.1rem',
                    fontSize: '0.88rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(0,0,0,0.04)',
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>{authLoading ? 'Signing in...' : 'Sign In with Google'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div style={{ background: '#f5f8f5', border: '1px solid #c8e6c9', borderRadius: '8px', padding: '0.8rem 1.2rem', marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CheckCircle size={18} color="#2e7d32" weight="fill" />
                <span style={{ fontSize: '0.88rem', color: '#2e7d32' }}>
                  Ordering as: <strong>{user.displayName || user.email}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => signOut(auth)}
                style={{ background: 'none', border: 'none', color: '#666', fontSize: '0.8rem', textDecoration: 'underline', cursor: 'pointer' }}
              >
                Switch Account
              </button>
            </div>
          )}

          <form className={styles.form} onSubmit={handleProceedToPayment}>
            <h2 className={`serif ${styles.formTitle}`}>Delivery Address</h2>

            <div className={styles.row}>
              <div className={styles.field} style={{ flex: '1 1 240px' }}>
                <label>Full Name *</label>
                <input
                  name="name"
                  value={form.name}
                  onChange={handleFormChange}
                  placeholder="Arjun Sharma"
                  required
                />
              </div>
              <div className={styles.field} style={{ flex: '1 1 240px' }}>
                <label>Email Address *</label>
                <input
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleFormChange}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.field} style={{ flex: '1 1 240px' }}>
                <label>Mobile Number (for Delivery & Updates) *</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <span style={{
                    position: 'absolute',
                    left: '14px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: '#666',
                    pointerEvents: 'none'
                  }}>+91</span>
                  <input
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={handleFormChange}
                    placeholder="98765 43210"
                    maxLength={14}
                    style={{ paddingLeft: '48px', width: '100%' }}
                    required
                  />
                </div>
                {phoneFeedback && (
                  <span style={{ fontSize: '0.78rem', color: phoneFeedback.valid ? '#2e7d32' : '#c00', marginTop: '0.2rem', display: 'block' }}>
                    {phoneFeedback.msg}
                  </span>
                )}
              </div>

              <div className={styles.field} style={{ flex: '1 1 240px' }}>
                <label>Confirm Mobile Number *</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <span style={{
                    position: 'absolute',
                    left: '14px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: '#666',
                    pointerEvents: 'none'
                  }}>+91</span>
                  <input
                    name="confirmPhone"
                    type="tel"
                    value={confirmPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfirmPhone(val);
                      try {
                        const cur = JSON.parse(sessionStorage.getItem('amata_checkout_form') || '{}');
                        sessionStorage.setItem('amata_checkout_form', JSON.stringify({ ...cur, confirmPhone: val }));
                      } catch (err) {}
                    }}
                    placeholder="Re-enter 10-digit number"
                    maxLength={14}
                    style={{ paddingLeft: '48px', width: '100%' }}
                    required
                  />
                </div>
                {confirmFeedback && (
                  <span style={{ fontSize: '0.78rem', color: confirmFeedback.valid ? '#2e7d32' : '#c00', marginTop: '0.2rem', display: 'block' }}>
                    {confirmFeedback.msg}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.field}>
              <label>Shipping Address *</label>
              <input
                name="address"
                value={form.address}
                onChange={handleFormChange}
                placeholder="Street address, Flat, House No."
                required
              />
            </div>

            <div className={styles.row}>
              <div className={styles.field}>
                <label>City *</label>
                <input
                  name="city"
                  value={form.city}
                  onChange={handleFormChange}
                  placeholder="Kolkata"
                  required
                />
              </div>
              <div className={styles.field}>
                <label>State *</label>
                <input
                  name="state"
                  value={form.state}
                  onChange={handleFormChange}
                  placeholder="West Bengal"
                  required
                />
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.field}>
                <label>Pincode *</label>
                <input
                  name="pincode"
                  value={form.pincode}
                  onChange={handleFormChange}
                  placeholder="700001"
                  required
                />
                {pincodeStatus && (
                  <span style={{ fontSize: '0.78rem', color: pincodeStatus.startsWith('✓') ? '#2e7d32' : '#888', marginTop: '0.3rem', display: 'block' }}>
                    {pincodeStatus}
                  </span>
                )}
              </div>
              <div className={styles.field}>
                <label>Country</label>
                <input name="country" value="India" disabled style={{ opacity: 0.6 }} />
              </div>
            </div>

            <button
              type="submit"
              className="amata-btn"
              disabled={loading}
              style={{ marginTop: '2rem', width: '100%', padding: '1.1rem' }}
            >
              {loading ? 'Initializing Secure Payment...' : (user ? `Pay ₹${total.toFixed(2)} with Razorpay` : `Continue to Payment (₹${total.toFixed(2)})`)}
            </button>

            <div style={{ marginTop: '1rem', textAlign: 'center' }}>
              <span style={{ fontSize: '0.8rem', color: '#777' }}>
                🔒 256-bit Encrypted SSL Payment via Razorpay Gateway
              </span>
            </div>
          </form>
        </div>

        <div className={styles.summaryCol}>
          <h3 className={`serif ${styles.summaryTitle}`}>Satchel Bag Summary</h3>
          <div className={styles.summaryItems}>
            {items.map((item) => (
              <div key={item.id} className={styles.summaryItem}>
                <img src={item.primaryImage} alt={item.name} className={styles.summaryImg} />
                <div className={styles.summaryInfo}>
                  <div className="serif">{item.name}</div>
                  <div className={styles.summaryQty}>Qty: {item.qty}</div>
                </div>
                <div className={styles.summaryPrice}>₹{(item.price * item.qty).toFixed(2)}</div>
              </div>
            ))}
          </div>
          <div className={styles.summaryTotal}>
            <span className="serif">Total</span>
            <span className="serif">₹{total.toFixed(2)}</span>
          </div>

          <div style={{ marginTop: '2rem', textAlign: 'center' }}>
            <Link href="/" className="amata-btn amata-btn--sand" style={{ display: 'block', width: '100%' }}>
              ← Return to Main Site
            </Link>
          </div>
        </div>
      </div>

      {/* Checkout Authentication Gating Modal */}
      {showAuthModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            backdropFilter: 'blur(3px)',
          }}
          onClick={() => setShowAuthModal(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '460px',
              width: '100%',
              padding: '2.5rem',
              position: 'relative',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowAuthModal(false)}
              style={{
                position: 'absolute',
                top: '1.2rem',
                right: '1.2rem',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#666',
              }}
              aria-label="Close"
            >
              <X size={20} />
            </button>

            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <span style={{ fontSize: '0.75rem', letterSpacing: '0.15em', textTransform: 'uppercase', opacity: 0.6 }}>
                SECURE CHECKOUT
              </span>
              <h3 className="serif" style={{ fontSize: '1.6rem', marginTop: '0.3rem', marginBottom: '0.5rem' }}>
                Sign In to Place Order
              </h3>
              <p style={{ opacity: 0.75, fontSize: '0.88rem', lineHeight: 1.5 }}>
                Sign in with Google to link your order to your account, receive live Delhivery tracking alerts, and download your GST tax bill.
              </p>
            </div>

            {authError && (
              <div style={{ padding: '0.8rem', background: '#fff0f0', color: '#c00', borderRadius: '4px', fontSize: '0.85rem', marginBottom: '1rem', textAlign: 'center' }}>
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authLoading}
              style={{
                width: '100%',
                padding: '0.85rem',
                border: '1px solid rgba(0,0,0,0.15)',
                borderRadius: '6px',
                background: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.8rem',
                fontSize: '0.95rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                marginBottom: '1.2rem',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{authLoading ? 'Signing in...' : 'Continue with Google (1-Click)'}</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', margin: '1.2rem 0', opacity: 0.5 }}>
              <div style={{ flex: 1, height: '1px', background: '#ccc' }} />
              <span style={{ fontSize: '0.8rem' }}>or sign in with email</span>
              <div style={{ flex: 1, height: '1px', background: '#ccc' }} />
            </div>

            <form onSubmit={handleEmailAuth}>
              <div style={{ marginBottom: '0.8rem' }}>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email Address"
                  required
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    border: '1px solid rgba(0,0,0,0.15)',
                    borderRadius: '4px',
                    fontSize: '0.9rem',
                    outline: 'none',
                    background: '#fcfbfa'
                  }}
                />
              </div>

              <div style={{ marginBottom: '1.2rem' }}>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Password"
                  required
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    border: '1px solid rgba(0,0,0,0.15)',
                    borderRadius: '4px',
                    fontSize: '0.9rem',
                    outline: 'none',
                    background: '#fcfbfa'
                  }}
                />
              </div>

              <button
                type="submit"
                className="amata-btn"
                disabled={authLoading}
                style={{ width: '100%', padding: '0.85rem' }}
              >
                {authLoading ? 'Verifying...' : (isSignUp ? 'Create Account & Continue' : 'Sign In & Continue')}
              </button>
            </form>

            <div style={{ textAlign: 'center', marginTop: '1.2rem', fontSize: '0.82rem', color: '#666' }}>
              {isSignUp ? (
                <span>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setIsSignUp(false)}
                    style={{ background: 'none', border: 'none', color: '#2a241f', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}
                  >
                    Sign In
                  </button>
                </span>
              ) : (
                <span>
                  New to Amata?{' '}
                  <button
                    type="button"
                    onClick={() => setIsSignUp(true)}
                    style={{ background: 'none', border: 'none', color: '#2a241f', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}
                  >
                    Create an account
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Contact Number Confirmation Modal */}
      {showPhoneConfirmModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            backdropFilter: 'blur(3px)',
          }}
          onClick={() => setShowPhoneConfirmModal(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '460px',
              width: '100%',
              padding: '2.4rem 2.2rem',
              position: 'relative',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: '#e8f5e9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.2rem auto',
              color: '#2e7d32'
            }}>
              <PhoneCall size={28} weight="fill" />
            </div>

            <span style={{ fontSize: '0.75rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: '#888', fontWeight: 600 }}>
              DELIVERY CONTACT VERIFICATION
            </span>
            <h3 className="serif" style={{ fontSize: '1.55rem', marginTop: '0.4rem', marginBottom: '0.6rem', color: '#2a241f' }}>
              Confirm Contact Number
            </h3>

            <div style={{
              background: '#fcfbfa',
              border: '2px solid #b7b198',
              borderRadius: '8px',
              padding: '1.1rem',
              margin: '1.2rem 0',
            }}>
              <div style={{ fontSize: '0.75rem', color: '#777', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Delivery Phone Number
              </div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, color: '#1a1a1a', letterSpacing: '0.05em', marginTop: '0.2rem' }}>
                +91 {sanitizePhone(form.phone)}
              </div>
            </div>

            <p style={{ fontSize: '0.85rem', color: '#555', lineHeight: 1.5, marginBottom: '1.8rem' }}>
              Delhivery courier executives will call and send WhatsApp dispatch updates to this number. Please ensure it is accurate to avoid shipment return.
            </p>

            <div style={{ display: 'flex', gap: '0.8rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setShowPhoneConfirmModal(false)}
                className="amata-btn amata-btn--sand"
                style={{ flex: 1, padding: '0.85rem' }}
              >
                Edit Number
              </button>
              <button
                type="button"
                onClick={handleFinalConfirmAndPay}
                className="amata-btn"
                disabled={loading}
                style={{ flex: 1.4, padding: '0.85rem' }}
              >
                {loading ? 'Initializing...' : `Confirm & Pay`}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

