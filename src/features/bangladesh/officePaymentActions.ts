import type { OfficeApiClient, OfficePaymentView } from '../../api/office/office-client.mjs';

type PaymentClient = Pick<OfficeApiClient, 'intakeCommand'|'simulatePayment'|'paymentStatus'|'cancelPayment'>;
type SimulationArgs = Parameters<OfficeApiClient['simulatePayment']>[1];
type CancellationArgs = Parameters<OfficeApiClient['cancelPayment']>[1];

// A company order belongs to the submission, even when the screen shows one member.
export function officePaymentActions(client: PaymentClient, caseId: string, companyOrderId: string | null, useIntakeCancel = false) {
  const companyOrder = (payment: OfficePaymentView) => companyOrderId === payment.orderId;
  return {
    simulate: (payment: OfficePaymentView, args: SimulationArgs) => companyOrder(payment)
      ? client.simulatePayment(payment.orderId, args)
      : client.intakeCommand<OfficePaymentView>(caseId, {operation:'A10',resourceId:payment.orderId,args}),
    status: (payment: OfficePaymentView) => companyOrder(payment)
      ? client.paymentStatus(payment.orderId)
      : client.intakeCommand<OfficePaymentView>(caseId, {operation:'A12',resourceId:payment.orderId,args:{}}),
    cancel: (payment: OfficePaymentView, args: CancellationArgs) => {
      if (!payment.attempt?.attemptId) throw Error('INVALID_STATE');
      return companyOrder(payment) || !useIntakeCancel
        ? client.cancelPayment(payment.attempt.attemptId, args)
        : client.intakeCommand<OfficePaymentView>(caseId, {operation:'A11',resourceId:payment.attempt.attemptId,args});
    },
  };
}
