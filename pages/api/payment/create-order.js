import crypto from 'crypto';
import Razorpay from 'razorpay';
import { adminAuth, adminDb } from '../../../src/lib/firebase-admin';
import productsData from '../../../src/data/products';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { items, address } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Cart items are required' });
  }

  if (!address || !address.name || !address.phone || !address.address || !address.pincode) {
    return res.status(400).json({ error: 'Complete delivery address is required' });
  }

  // Strict Indian mobile phone validation & sanitization (10 digits starting with 6-9)
  let cleanPhone = (address.phone || '').toString().replace(/[\s\-\(\)\.]/g, '');
  if (cleanPhone.startsWith('+91')) cleanPhone = cleanPhone.slice(3);
  else if (cleanPhone.startsWith('91') && cleanPhone.length === 12) cleanPhone = cleanPhone.slice(2);
  else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) cleanPhone = cleanPhone.slice(1);

  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res.status(400).json({ error: 'A valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9) is required for shipping.' });
  }
  address.phone = cleanPhone;

  // Authoritative UID derivation: verify Firebase token if present, else fallback to 'guest'
  let authoritativeUid = 'guest';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      if (adminAuth) {
        const decodedToken = await adminAuth.verifyIdToken(token);
        authoritativeUid = decodedToken.uid;
      }
    } catch (authErr) {
      console.warn('[create-order auth token notice]: Invalid token supplied, proceeding as guest:', authErr.message);
    }
  }

  // Calculate authoritative order total server-side to prevent price tampering
  let calculatedTotal = 0;
  const verifiedItems = [];

  for (const item of items) {
    const product = productsData.find(
      (p) => p.id === item.id || p.slug === item.slug || (item.id && item.id.startsWith(p.id))
    );
    if (!product) {
      return res.status(400).json({ error: `Product not found: ${item.name || item.id}` });
    }
    const qty = Math.max(1, parseInt(item.qty || 1, 10));
    const itemTotal = product.price * qty;
    calculatedTotal += itemTotal;

    const itemTaxable = Math.round((itemTotal / 1.05) * 100) / 100;
    const itemGst = Math.round((itemTotal - itemTaxable) * 100) / 100;

    verifiedItems.push({
      id: product.id,
      name: product.name,
      hsnCode: product.hsnCode || '0902',
      gstRate: product.gstRate || 5,
      price: product.price,
      qty,
      total: itemTotal,
      taxableAmount: itemTaxable,
      gstAmount: itemGst,
      primaryImage: product.primaryImage
    });
  }

  if (calculatedTotal <= 0) {
    return res.status(400).json({ error: 'Invalid order total' });
  }

  // GST Breakdown calculation for Tea (HSN 0902 @ 5%)
  // Origin State: West Bengal (Code: 19)
  const stateStr = (address.state || '').toLowerCase().trim();
  const pinStr = (address.pincode || '').toString().trim();
  const isWestBengal =
    stateStr.includes('bengal') ||
    stateStr === 'wb' ||
    /^(70|71|72|73|74)/.test(pinStr);

  const taxableAmount = Math.round((calculatedTotal / 1.05) * 100) / 100;
  const totalGst = Math.round((calculatedTotal - taxableAmount) * 100) / 100;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  const taxType = isWestBengal ? 'INTRA_STATE' : 'INTER_STATE';

  if (isWestBengal) {
    cgst = Math.round((totalGst / 2) * 100) / 100;
    sgst = Math.round((totalGst - cgst) * 100) / 100;
    igst = 0;
  } else {
    igst = totalGst;
    cgst = 0;
    sgst = 0;
  }

  const isProd = process.env.NEXT_PUBLIC_PRODUCTION === 'TRUE';
  let key_id = isProd ? process.env.RAZORPAY_PROD_KEY_ID : process.env.RAZORPAY_TEST_KEY_ID;
  let key_secret = isProd ? process.env.RAZORPAY_PROD_KEY_SECRET : process.env.RAZORPAY_TEST_KEY_SECRET;

  if (key_id) key_id = key_id.trim();
  if (key_secret) key_secret = key_secret.trim();

  if (!key_id || !key_secret) {
    return res.status(500).json({ error: 'Razorpay API keys are not configured' });
  }

  const rzp = new Razorpay({ key_id, key_secret });

  try {
    // Cryptographically secure random 8-character hex order ID (prevents sequential scanning)
    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const customOrderId = `AMT-${randomHex}`;
    const rzpAmountPaise = Math.round(calculatedTotal * 100);

    const rzpOrder = await rzp.orders.create({
      amount: rzpAmountPaise,
      currency: 'INR',
      receipt: `rcpt_${customOrderId}`,
      notes: {
        orderId: customOrderId,
        customerName: address.name,
        customerPhone: address.phone
      }
    });

    const nowIso = new Date().toISOString();
    const invoiceNumber = `AMT-INV-${customOrderId.replace('AMT-', '')}`;

    const orderData = {
      orderId: customOrderId,
      uid: authoritativeUid,
      amount: calculatedTotal,
      taxableAmount,
      gstAmount: totalGst,
      cgst,
      sgst,
      igst,
      taxType,
      hsnCode: '0902',
      gstRate: 5,
      invoiceNumber,
      invoiceDate: nowIso,
      sellerDetails: {
        legalName: 'Amata Jute Tea LLP',
        tradeName: 'Amata Brew',
        fssai: '12826999000241',
        gstin: process.env.SELLER_GSTIN || '19AAXCA1234F1Z5',
        originAddress: '79 A/A GT Road West, Amulyakanan, Srerampore, Hooghly, West Bengal 712203',
        originState: 'West Bengal',
        originStateCode: '19'
      },
      items: verifiedItems,
      address,
      status: 'pending',
      razorpayOrderId: rzpOrder.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Store in Firestore with fallback for dev testing
    try {
      if (adminDb) {
        await adminDb.collection('orders').doc(customOrderId).set(orderData);
      } else {
        throw new Error('adminDb not initialized');
      }
    } catch (dbErr) {
      console.warn('[Firestore create-order fallback]: Using in-memory store for dev test:', dbErr.message);
      global._mockOrders = global._mockOrders || new Map();
      global._mockOrders.set(customOrderId, orderData);
    }

    return res.status(200).json({ 
      success: true, 
      orderId: customOrderId, 
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      key_id,
      invoiceNumber,
      taxableAmount,
      gstAmount: totalGst,
      cgst,
      sgst,
      igst,
      taxType
    });
  } catch (err) {
    console.error('[create-order error]:', err);
    if (err.statusCode === 401 || err?.error?.description === 'Authentication failed') {
      return res.status(500).json({
        error: 'Payment gateway authentication failed. Please contact administrator.'
      });
    }
    return res.status(500).json({ error: 'Failed to create order. Please try again.' });
  }
}
