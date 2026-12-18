import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({
  createIntent: vi.fn(),
  confirmPayment: vi.fn(),
  stripeConfirmPayment: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/query/hooks/use-payments', () => ({
  useCreateStripePaymentIntent: () => ({ mutateAsync: mocks.createIntent }),
  useConfirmStripePayment: () => ({
    mutateAsync: mocks.confirmPayment,
    isPending: false,
  }),
}));

vi.mock('@/lib/stripe/client', () => ({
  getStripe: () => Promise.resolve({}),
}));

vi.mock('@stripe/react-stripe-js', async () => {
  const ReactModule = await import('react');
  return {
    Elements: ({ children }: { children?: ReactNode }) =>
      ReactModule.createElement('div', null, children),
    PaymentElement: () =>
      ReactModule.createElement('div', { 'data-testid': 'payment-element' }),
    useStripe: () => ({ confirmPayment: mocks.stripeConfirmPayment }),
    useElements: () => ({}),
  };
});

vi.mock('react-hot-toast', () => ({
  default: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

import { StripePaymentModal } from '../StripePaymentModal';

describe('StripePaymentModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createIntent.mockResolvedValue({
      paymentIntentId: 'pi_1',
      clientSecret: 'cs_test_123',
      amount: 500,
      currency: 'usd',
      status: 'requires_payment_method',
    });
    mocks.confirmPayment.mockResolvedValue({
      id: 'pay_1',
      agreementId: 'agreement-1',
    });
  });

  it('does not create a payment intent while closed', () => {
    render(
      <StripePaymentModal isOpen={false} onClose={vi.fn()} amount={500} />,
    );

    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it('creates a payment intent and renders the Stripe card form', async () => {
    render(
      <StripePaymentModal
        isOpen
        onClose={vi.fn()}
        agreementId="agreement-1"
        amount={500}
      />,
    );

    await waitFor(() => {
      expect(mocks.createIntent).toHaveBeenCalledWith(
        expect.objectContaining({ agreementId: 'agreement-1', amount: 500 }),
      );
    });

    expect(await screen.findByTestId('payment-element')).toBeInTheDocument();
  });

  it('shows the error and a retry action when the intent call fails', async () => {
    mocks.createIntent.mockRejectedValue(new Error('Stripe unavailable'));

    render(
      <StripePaymentModal
        isOpen
        onClose={vi.fn()}
        agreementId="agreement-1"
        amount={500}
      />,
    );

    expect(await screen.findByText('Stripe unavailable')).toBeInTheDocument();
    expect(screen.getByText('Try again')).toBeInTheDocument();

    mocks.createIntent.mockResolvedValue({
      paymentIntentId: 'pi_2',
      clientSecret: 'cs_test_456',
      amount: 500,
      currency: 'usd',
      status: 'requires_payment_method',
    });

    fireEvent.click(screen.getByText('Try again'));

    await waitFor(() => {
      expect(mocks.createIntent).toHaveBeenCalledTimes(2);
    });
  });

  it('finalizes the payment on the backend after Stripe confirms the card', async () => {
    mocks.stripeConfirmPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_1', status: 'succeeded' },
    });
    const onSuccess = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <StripePaymentModal
        isOpen
        onClose={onClose}
        agreementId="agreement-1"
        amount={500}
        onSuccess={onSuccess}
      />,
    );

    const payButton = await screen.findByRole('button', { name: /^pay/i });
    fireEvent.click(payButton);

    await waitFor(() => {
      expect(mocks.confirmPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentIntentId: 'pi_1',
          agreementId: 'agreement-1',
        }),
      );
    });

    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith(
        'Payment processed successfully',
      );
    });
    expect(onSuccess).toHaveBeenCalledWith('pay_1');
    expect(onClose).toHaveBeenCalled();
  });

  it('surfaces card errors and does not close the modal', async () => {
    mocks.stripeConfirmPayment.mockResolvedValue({
      error: { message: 'Your card was declined.' },
    });
    const onClose = vi.fn();

    render(
      <StripePaymentModal
        isOpen
        onClose={onClose}
        agreementId="agreement-1"
        amount={500}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: /^pay/i }));

    expect(
      await screen.findByText('Your card was declined.'),
    ).toBeInTheDocument();
    expect(mocks.confirmPayment).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
