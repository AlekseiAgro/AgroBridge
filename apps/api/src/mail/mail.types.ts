import type { Locale } from '@agrobridge/shared';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};

export type MailRecipient = {
  email: string;
  locale: Locale | string;
  displayName?: string | null;
};

export type EmailTemplateKey =
  | 'welcome'
  | 'rfqCreated'
  | 'rfqPreorderCreated'
  | 'rfqOfferCreated'
  | 'rfqAccepted'
  | 'rfqDeclinedByBuyer'
  | 'rfqDeclinedByFarmer'
  | 'rfqCancelled'
  | 'productApproved'
  | 'productRejected'
  | 'productPendingModeration'
  | 'verificationPendingModeration'
  | 'verificationApproved'
  | 'verificationRejected'
  | 'newProductListing'
  | 'newPurchaseRequest'
  | 'purchaseQuoteReceived'
  | 'purchaseQuoteAccepted'
  | 'purchaseQuoteDeclined'
  | 'purchaseQuoteWithdrawn'
  | 'purchaseRequestClosed'
  | 'purchaseRequestCancelled'
  | 'verificationCode'
  | 'accountDeletionCode'
  | 'emailChangeCode'
  | 'passwordReset'
  | 'harvestPreorderOpen'
  | 'watchAvailable'
  | 'watchPreorderCrop'
  | 'watchPreorderProduced'
  | 'watchReservationPlanting'
  | 'watchPreorderSupplies'
  | 'chatMessage';
