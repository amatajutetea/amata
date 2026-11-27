import { useEffect } from 'react';
import { X, Printer, DownloadSimple, CheckCircle } from '@phosphor-icons/react';

export default function TaxInvoiceModal({ isOpen, onClose, order }) {
  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen || !order) return null;

  const address = order.address || {};
  const items = order.items || [];
  const seller = order.sellerDetails || {
    legalName: 'Amata Jute Tea LLP',
    tradeName: 'Amata Brew',
    fssai: '12826999000241',
    gstin: '19AAXCA1234F1Z5',
    originAddress: '79 A/A GT Road West, Amulyakanan, Srerampore, Hooghly, West Bengal 712203',
    originState: 'West Bengal',
    originStateCode: '19',
  };

  const invoiceNumber = order.invoiceNumber || `AMT-INV-${(order.orderId || '').replace('AMT-', '')}`;
  const invoiceDate = order.invoiceDate ? new Date(order.invoiceDate).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }) : new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const totalAmount = order.amount || 0;
  const taxableAmount = order.taxableAmount !== undefined ? order.taxableAmount : Math.round((totalAmount / 1.05) * 100) / 100;
  const gstAmount = order.gstAmount !== undefined ? order.gstAmount : Math.round((totalAmount - taxableAmount) * 100) / 100;
  
  const isIntraState = order.taxType === 'INTRA_STATE' || (!order.taxType && (address.state || '').toLowerCase().includes('bengal'));
  const cgst = order.cgst !== undefined ? order.cgst : (isIntraState ? Math.round((gstAmount / 2) * 100) / 100 : 0);
  const sgst = order.sgst !== undefined ? order.sgst : (isIntraState ? Math.round((gstAmount - cgst) * 100) / 100 : 0);
  const igst = order.igst !== undefined ? order.igst : (!isIntraState ? gstAmount : 0);

  function handlePrint() {
    window.print();
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        backdropFilter: 'blur(3px)',
      }}
      onClick={onClose}
    >
      <div
        id="tax-invoice-printable"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '8px',
          maxWidth: '820px',
          width: '100%',
          maxHeight: '94vh',
          overflowY: 'auto',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
          padding: '2.5rem 3rem',
          position: 'relative',
          color: '#1a1a1a',
          fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
          lineHeight: 1.5,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Screen Action Bar (hidden on print) */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid #eaeaea' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#2e7d32', fontWeight: 600, fontSize: '0.9rem' }}>
            <CheckCircle size={20} weight="fill" />
            <span>Official GST Tax Invoice (Rule 46, CGST Rules 2017)</span>
          </div>
          <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
            <button
              onClick={handlePrint}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: '#4a3f35',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                padding: '0.55rem 1.1rem',
                fontSize: '0.88rem',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <Printer size={16} />
              <span>Print / Save PDF</span>
            </button>
            <button
              onClick={onClose}
              style={{
                background: '#f2f0eb',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#555',
              }}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Invoice Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #222', paddingBottom: '1.2rem', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span style={{ fontSize: '0.75rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: '#888', fontWeight: 600 }}>TAX INVOICE</span>
            <h1 style={{ fontFamily: 'Cinzel, Georgia, serif', fontSize: '1.8rem', margin: '0.2rem 0', color: '#2a241f', letterSpacing: '0.02em' }}>
              AMATA JUTE TEA LLP
            </h1>
            <div style={{ fontSize: '0.82rem', color: '#555', maxWidth: '380px' }}>
              {seller.originAddress}<br />
              <strong>FSSAI Lic. No:</strong> {seller.fssai} | <strong>State:</strong> {seller.originState} (Code {seller.originStateCode})<br />
              <strong>GSTIN:</strong> {seller.gstin}
            </div>
          </div>

          <div style={{ textAlign: 'right', minWidth: '220px' }}>
            <div style={{ background: '#fbf9f5', border: '1px solid #e8e4dc', borderRadius: '6px', padding: '0.8rem 1rem', display: 'inline-block', textAlign: 'left', width: '100%' }}>
              <div style={{ fontSize: '0.78rem', color: '#666', textTransform: 'uppercase' }}>Invoice Number</div>
              <div style={{ fontWeight: 700, fontSize: '1rem', color: '#2a241f', marginBottom: '0.4rem' }}>{invoiceNumber}</div>
              
              <div style={{ fontSize: '0.78rem', color: '#666' }}>Invoice Date: <strong>{invoiceDate}</strong></div>
              <div style={{ fontSize: '0.78rem', color: '#666' }}>Order ID: <strong>{order.orderId}</strong></div>
              {order.razorpayPaymentId && (
                <div style={{ fontSize: '0.75rem', color: '#666' }}>Gateway Ref: <strong>{order.razorpayPaymentId}</strong></div>
              )}
            </div>
          </div>
        </div>

        {/* Billing & Shipping Details */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '1.5rem', background: '#faf9f6', padding: '1.2rem', borderRadius: '6px', border: '1px solid #f0eee8' }}>
          <div>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#777', fontWeight: 600, marginBottom: '0.4rem' }}>
              BILLED & SHIPPED TO:
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#111' }}>{address.name || 'Valued Customer'}</div>
            <div style={{ fontSize: '0.85rem', color: '#444', marginTop: '0.2rem' }}>
              {address.address}<br />
              {address.city ? `${address.city}, ` : ''}{address.state} - {address.pincode}<br />
              Country: India<br />
              Phone: {address.phone}<br />
              {address.email && <span>Email: {address.email}</span>}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#777', fontWeight: 600, marginBottom: '0.4rem' }}>
              SUPPLY DETAILS:
            </div>
            <div style={{ fontSize: '0.85rem', color: '#444' }}>
              <strong>Place of Supply:</strong> {address.state || 'West Bengal'}<br />
              <strong>Supply Type:</strong> {isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}<br />
              <strong>Reverse Charge Applicable:</strong> No<br />
              <strong>Payment Mode:</strong> Prepaid (Online via Razorpay)<br />
              <strong>Fulfillment Partner:</strong> Delhivery Surface Express
            </div>
          </div>
        </div>

        {/* Itemized Goods Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: '#2a241f', color: '#ffffff', textAlign: 'left' }}>
              <th style={{ padding: '0.65rem 0.8rem', borderRadius: '4px 0 0 0' }}>#</th>
              <th style={{ padding: '0.65rem 0.8rem' }}>Description of Goods</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'center' }}>HSN</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'center' }}>Qty</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'right' }}>MRP (₹)</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'right' }}>Taxable Val (₹)</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'center' }}>GST %</th>
              <th style={{ padding: '0.65rem 0.8rem', textAlign: 'right', borderRadius: '0 4px 0 0' }}>Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const qty = item.qty || 1;
              const itemTotal = (item.price || 0) * qty;
              const itemTaxable = item.taxableAmount || Math.round((itemTotal / 1.05) * 100) / 100;
              return (
                <tr key={idx} style={{ borderBottom: '1px solid #eae6df' }}>
                  <td style={{ padding: '0.75rem 0.8rem', color: '#777' }}>{idx + 1}</td>
                  <td style={{ padding: '0.75rem 0.8rem', fontWeight: 500 }}>
                    {item.name}
                    <div style={{ fontSize: '0.75rem', color: '#777' }}>Moroheiya Prebiotic Infusion (24 Sachets)</div>
                  </td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'center', color: '#555' }}>{item.hsnCode || '0902'}</td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'center' }}>{qty}</td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'right' }}>₹{(item.price || 0).toFixed(2)}</td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'right' }}>₹{itemTaxable.toFixed(2)}</td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'center' }}>5%</td>
                  <td style={{ padding: '0.75rem 0.8rem', textAlign: 'right', fontWeight: 600 }}>₹{itemTotal.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Tax Summary Breakdown */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '2rem' }}>
          <div style={{ width: '320px', background: '#fdfbf7', border: '1px solid #eae6df', borderRadius: '6px', padding: '1rem 1.2rem', fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', color: '#555' }}>
              <span>Total Taxable Value:</span>
              <span>₹{taxableAmount.toFixed(2)}</span>
            </div>

            {isIntraState ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', color: '#555' }}>
                  <span>CGST @ 2.5%:</span>
                  <span>₹{cgst.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', color: '#555' }}>
                  <span>SGST @ 2.5%:</span>
                  <span>₹{sgst.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', color: '#555' }}>
                <span>IGST @ 5.0%:</span>
                <span>₹{igst.toFixed(2)}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', color: '#555' }}>
              <span>Shipping & Delivery:</span>
              <span style={{ color: '#2e7d32', fontWeight: 500 }}>FREE</span>
            </div>

            <div style={{ borderTop: '2px solid #2a241f', marginTop: '0.6rem', paddingTop: '0.6rem', display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.05rem', color: '#2a241f' }}>
              <span>Invoice Total (INR):</span>
              <span>₹{totalAmount.toFixed(2)}</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#777', marginTop: '0.3rem', textAlign: 'right' }}>
              (All Taxes Included)
            </div>
          </div>
        </div>

        {/* Declaration & Footer */}
        <div style={{ borderTop: '1px dashed #ccc', paddingTop: '1.2rem', fontSize: '0.78rem', color: '#666', lineHeight: 1.6 }}>
          <div style={{ fontWeight: 600, color: '#333', marginBottom: '0.2rem' }}>Declaration & Terms:</div>
          <div>1. We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
          <div>2. Covered under HSN Chapter 0902 (Tea/Herbal Infusions) taxable at 5% GST. FSSAI Lic. No: 12826999000241.</div>
          <div>3. This is an electronically generated Tax Invoice under Rule 46 of the CGST Rules, 2017 and requires no physical signature.</div>
          <div style={{ marginTop: '0.8rem', textAlign: 'center', color: '#999', fontSize: '0.72rem' }}>
            Amata Jute Tea LLP • Hooghly, West Bengal • Support: help@amata.in
          </div>
        </div>

        {/* CSS for printing */}
        <style jsx global>{`
          @media print {
            body * {
              visibility: hidden;
            }
            #tax-invoice-printable,
            #tax-invoice-printable * {
              visibility: visible;
            }
            #tax-invoice-printable {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              max-width: 100% !important;
              box-shadow: none !important;
              padding: 0 !important;
              margin: 0 !important;
            }
            .no-print {
              display: none !important;
            }
          }
        `}</style>
      </div>
    </div>
  );
}
