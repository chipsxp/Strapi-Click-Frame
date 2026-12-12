import React, { useState } from 'react';
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js';
import toast from 'react-hot-toast';
import styles from './SupportHubModal.module.css';

interface SupportHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  paypalClientId: string;
  isLoggedIn: boolean;
  defaultNickname: string;
}

interface PayPalOrderApiResult {
  id?: string;
  error?: string | { message?: string };
  message?: string;
  details?: Array<{ issue?: string; description?: string }>;
}

interface PayPalCaptureApiResult {
  success?: boolean;
  error?: string | { message?: string };
  message?: string;
}

interface ApproveData {
  orderID: string;
}

function extractApiError(payload: {
  error?: string | { message?: string };
  message?: string;
  details?: Array<{ issue?: string; description?: string }>;
}): string {
  const detail = payload.details?.[0];
  if (detail) {
    return `${detail.issue || ''} ${detail.description || ''}`.trim();
  }
  if (typeof payload.error === 'string') return payload.error;
  if (payload.error?.message) return payload.error.message;
  return payload.message || 'Payment request failed';
}

export default function SupportHubModal({
  isOpen,
  onClose,
  paypalClientId,
  isLoggedIn,
  defaultNickname,
}: SupportHubModalProps) {
  const [mode, setMode] = useState<'tip' | 'cheddar'>('tip');
  const [amount, setAmount] = useState<string>('5.00');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(!isLoggedIn);
  const [nickname, setNickname] = useState<string>(defaultNickname || '');

  if (!isOpen) return null;

  const handleCreateOrder = async (): Promise<string> => {
    try {
      const res = await fetch('/api/paypal/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: mode,
          amount: mode === 'tip' ? amount : '1.99',
        }),
      });
      const orderData = (await res.json()) as PayPalOrderApiResult;

      if (res.ok && orderData.id) {
        return orderData.id;
      }
      throw new Error(extractApiError(orderData));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start checkout';
      toast.error(`Could not initiate PayPal Checkout: ${message}`);
      throw err;
    }
  };

  const handleApprove = async (data: ApproveData): Promise<void> => {
    const toastId = toast.loading('Processing payment...');
    try {
      const res = await fetch('/api/paypal/capture-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderID: data.orderID,
          isAnonymous,
          nickname: isAnonymous ? 'Anonymous' : nickname,
          type: mode,
        }),
      });

      const captureData = (await res.json()) as PayPalCaptureApiResult;

      if (res.ok) {
        toast.success(
          mode === 'cheddar' ? 'Cheddar purchased successfully!' : 'Thank you for your donation!',
          { id: toastId }
        );
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        throw new Error(extractApiError(captureData));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Payment capture failed';
      toast.error(`Payment error: ${message}`, { id: toastId });
    }
  };

  const canCheckoutCheddar = mode !== 'cheddar' || isLoggedIn;

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modalContent}>
        <h2>Support the Hub</h2>
        <p className={styles.subtitle}>Help keep the fryers running and the chips crispy!</p>

        <div className={styles.tabs}>
          <button
            type="button"
            className={`${styles.tab} ${mode === 'tip' ? styles.activeTab : ''}`}
            onClick={() => setMode('tip')}
          >
            Tip Jar
          </button>
          <button
            type="button"
            className={`${styles.tab} ${mode === 'cheddar' ? styles.activeTab : ''}`}
            onClick={() => setMode('cheddar')}
          >
            Support Cheddar
          </button>
        </div>

        <div className={styles.formSection}>
          {mode === 'tip' ? (
            <div className={styles.field}>
              <label>Donation Amount (USD)</label>
              <div className={styles.amountInputWrapper}>
                <span className={styles.currencySymbol}>$</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={styles.amountInput}
                />
              </div>
            </div>
          ) : (
            <div className={styles.cheddarPromo}>
              <span className={styles.cheddarIcon}>🧀</span>
              <div className={styles.cheddarText}>
                <h3>Buy Support Cheddar</h3>
                <p>
                  {isLoggedIn
                    ? 'Buy extra Cheddar you can give on your favorite artists’ photos to help push them to win Photo of the Month!'
                    : 'Please log in first so your purchased Support Cheddar can be credited to your stash.'}
                </p>
                <strong>$1.99 USD each</strong>
              </div>
            </div>
          )}

          <div className={styles.anonToggle}>
            <label>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
              />
              Donate Anonymously
            </label>
          </div>

          {!isAnonymous && (
            <div className={styles.field}>
              <label>Display Nickname</label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Enter a nickname"
                className={styles.textInput}
              />
            </div>
          )}
        </div>

        <div className={styles.paypalContainer}>
          {!canCheckoutCheddar ? (
            <a href="/login" className={styles.closeBtn} style={{ display: 'inline-block', textDecoration: 'none' }}>
              Log In to Buy Cheddar
            </a>
          ) : paypalClientId ? (
            <PayPalScriptProvider
              options={{ clientId: paypalClientId, components: 'buttons', currency: 'USD' }}
            >
              <PayPalButtons
                style={{ layout: 'vertical', shape: 'pill' }}
                createOrder={handleCreateOrder}
                onApprove={handleApprove}
                onError={(err) => {
                  console.error('PayPal Error:', err);
                  toast.error('PayPal encountered an error. Please try again.');
                }}
              />
            </PayPalScriptProvider>
          ) : (
            <p className={styles.subtitle}>PayPal checkout is currently unavailable.</p>
          )}
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.closeBtn} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
