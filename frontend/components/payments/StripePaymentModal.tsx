'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BaseModal } from '@/components/modals/BaseModal';
import { Calendar, CreditCard, Loader2, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useDateFnsLocale } from '@/lib/utils/date-fns-locale';
import {
  useConfirmStripePayment,
  useCreateStripePaymentIntent,
} from '@/lib/query/hooks/use-payments';
import { formatCurrency } from '@/lib/utils/format';
import PaymentFormErrorBoundary from '@/components/payments/PaymentFormErrorBoundary';
import { StripeCardForm } from '@/components/payments/StripeCardForm';

export interface StripePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  agreementId?: string;
  amount?: number;
  currency?: string;
  dueDate?: string;
  description?: string;
  /** Called after the payment is recorded on the backend. */
  onSuccess?: (paymentId: string) => void | Promise<void>;
}

/**
 * Card payment modal backed by Stripe Elements + PaymentIntents.
 *
 * Flow: create a PaymentIntent on the backend → confirm the card with Stripe
 * in the browser → finalize the Payment record on the backend. Card details
 * are handled entirely by Stripe, so they never touch this app's DOM.
 */
export const StripePaymentModal: React.FC<StripePaymentModalProps> = ({
  isOpen,
  onClose,
  agreementId = '',
  amount = 0,
  currency = 'USD',
  dueDate,
  description,
  onSuccess,
}) => {
  const dateFnsLocale = useDateFnsLocale();
  const {
    mutate: startPaymentIntent,
    data: intent,
    error: intentError,
    isPending: isCreatingIntent,
  } = useCreateStripePaymentIntent();
  const confirmPayment = useConfirmStripePayment();

  const [isFinalizing, setIsFinalizing] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  // Re-create the PaymentIntent whenever the modal opens or the charge changes.
  useEffect(() => {
    if (!isOpen || amount <= 0) {
      return;
    }

    startPaymentIntent({ agreementId, amount, currency, description });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, agreementId, amount, currency, description, retryNonce]);

  const returnUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/user/payments?payment=processing`;
  }, []);

  const handleSuccess = async (paymentIntentId: string) => {
    setIsFinalizing(true);
    try {
      const payment = await confirmPayment.mutateAsync({
        paymentIntentId,
        agreementId,
      });
      toast.success('Payment processed successfully');
      await onSuccess?.(payment.id);
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Payment confirmation failed',
      );
    } finally {
      setIsFinalizing(false);
    }
  };

  const intentErrorText =
    intentError instanceof Error
      ? intentError.message
      : intentError
        ? 'Unable to start the card payment. Please try again.'
        : null;

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pay with card"
      subtitle="Complete your rent payment securely"
      size="md"
      loading={isFinalizing}
      loadingMessage="Confirming your payment"
    >
      <PaymentFormErrorBoundary>
        <div className="space-y-6">
          {/* Summary */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/30 rounded-2xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-brand-blue/10 rounded-xl flex items-center justify-center">
                <CreditCard className="text-brand-blue" size={20} />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                Card Payment
              </h3>
            </div>

            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Total Amount
            </p>
            <p className="text-3xl font-black text-brand-blue">
              {formatCurrency(amount, currency)}
            </p>

            {dueDate && (
              <div className="mt-3 flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
                <Calendar size={16} />
                <span>
                  Due:{' '}
                  {format(new Date(dueDate), 'MMMM d, yyyy', {
                    locale: dateFnsLocale,
                  })}
                </span>
              </div>
            )}
          </div>

          {/* Card entry */}
          {isCreatingIntent ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="w-6 h-6 animate-spin text-neutral-400" />
            </div>
          ) : intentErrorText ? (
            <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300">
              <p>{intentErrorText}</p>
              <button
                type="button"
                onClick={() => setRetryNonce((prev) => prev + 1)}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
              >
                Try again
              </button>
            </div>
          ) : intent?.clientSecret ? (
            <StripeCardForm
              clientSecret={intent.clientSecret}
              amount={amount}
              currency={currency}
              returnUrl={returnUrl}
              onSuccess={handleSuccess}
            />
          ) : null}

          {/* Security notice */}
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-800/30 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="text-green-600 shrink-0 mt-0.5"
                size={20}
              />
              <div className="text-sm text-green-900 dark:text-green-100">
                <p className="font-semibold mb-1">Secure card payment</p>
                <p>
                  Card details are collected and encrypted by Stripe. They never
                  pass through or get stored on Chioma&apos;s servers.
                </p>
              </div>
            </div>
          </div>
        </div>
      </PaymentFormErrorBoundary>
    </BaseModal>
  );
};
