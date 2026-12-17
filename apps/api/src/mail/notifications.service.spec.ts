import { ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import type { MailService } from './mail.service';

describe('NotificationsService', () => {
  const mail = {
    send: jest.fn().mockResolvedValue(undefined),
  };

  const userNotification = {
    create: jest.fn().mockResolvedValue({}),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn().mockResolvedValue(0),
    groupBy: jest.fn().mockResolvedValue([]),
  };

  let service: NotificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationsService(
      mail as unknown as MailService,
      {
        get: (key: string) => {
          if (key === 'WEB_PUBLIC_URL') return 'http://localhost:3000';
          return undefined;
        },
      } as ConfigService,
      {
        userNotification,
      } as never,
    );
  });

  it('sends verification through the mail abstraction with a UTF-8 subject', async () => {
    await service.notifyVerificationCode({
      user: { email: 'farmer@example.com', locale: 'ka', displayName: 'ნინო' },
      code: '123456',
      channel: 'email',
    });

    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'farmer@example.com',
        subject: 'AgroBridge-ის ვერიფიკაციის კოდი',
        text: expect.stringContaining('123456'),
      }),
    );
    expect(mail.send.mock.calls[0][0].text).toContain('ნინო');
  });

  it('sends a localized welcome email', async () => {
    await service.notifyWelcome({
      email: 'farmer@example.com',
      locale: 'ru',
      displayName: 'Nino',
      role: 'farmer',
    });

    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'farmer@example.com',
        subject: expect.stringContaining('AgroBridge'),
        text: expect.stringContaining('Nino'),
      }),
    );
    expect(mail.send.mock.calls[0][0].text).toContain('http://localhost:3000/ru/account');
  });

  it('does not throw when mail delivery fails', async () => {
    mail.send.mockRejectedValueOnce(new Error('smtp down'));

    await expect(
      service.notifyProductApproved({
        farmer: {
          email: 'farmer@example.com',
          locale: 'en',
          displayName: 'Farmer',
        },
        productTitle: 'Hazelnuts',
        productId: 'p1',
      }),
    ).resolves.toBeUndefined();
  });

  it('sends a localized product pending moderation email', async () => {
    await service.notifyProductPendingModeration({
      admin: {
        email: 'admin@example.com',
        locale: 'ru',
        displayName: 'Admin',
      },
      productTitle: 'Hazelnuts',
      productId: 'p1',
      sellerName: 'Nino',
    });

    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@example.com',
        subject: expect.stringContaining('Hazelnuts'),
        text: expect.stringContaining('Nino'),
      }),
    );
    expect(mail.send.mock.calls[0][0].text).toContain(
      'http://localhost:3000/ru/dashboard/admin?section=products&status=pending',
    );
  });

  it('sends a localized chat message email', async () => {
    await service.notifyChatMessage({
      recipient: {
        id: 'b1',
        email: 'buyer@example.com',
        locale: 'ru',
        displayName: 'Buyer',
      },
      senderName: 'Nino',
      preview: 'Hello from the farm',
      conversationId: 'c1',
    });

    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'buyer@example.com',
        subject: expect.stringContaining('Nino'),
        text: expect.stringContaining('Hello from the farm'),
      }),
    );
    expect(mail.send.mock.calls[0][0].text).toContain('http://localhost:3000/ru/dashboard/chat/c1');
  });

  it('tells admins a verification needs review without exposing the document', async () => {
    await service.notifyVerificationPendingModeration({
      admin: { email: 'admin@agrobridge.ge', locale: 'ru', displayName: 'Admin' },
      farmId: 'farm1',
      farmName: 'Kakheti Farm',
      sellerType: 'privateFarmer',
      submittedAt: new Date('2026-09-16T10:30:00.000Z'),
    });

    const sent = mail.send.mock.calls[0][0];
    expect(sent.to).toBe('admin@agrobridge.ge');
    expect(sent.subject).toContain('Kakheti Farm');
    expect(sent.text).toContain('частный фермер');
    expect(sent.text).toContain('farm1');
    expect(sent.text).toContain(
      'http://localhost:3000/ru/dashboard/admin?section=farms&status=documents',
    );
    expect(sent.text).not.toContain('/api/uploads/');
    expect(sent.text).not.toContain('farms/farm1/documents');
    expect(sent.text).not.toContain('/file');
  });

  it('reports whether the verification alert reached the admin', async () => {
    const params = {
      admin: { email: 'admin@agrobridge.ge', locale: 'ru', displayName: 'Admin' },
      farmId: 'farm1',
      farmName: 'Kakheti Farm',
      sellerType: 'privateFarmer' as const,
      submittedAt: new Date('2026-09-16T10:30:00.000Z'),
    };

    await expect(service.notifyVerificationPendingModeration(params)).resolves.toBe(true);

    mail.send.mockRejectedValueOnce(new Error('resend unavailable'));
    // Delivery failures stay non-throwing, but the caller must be able to retry later.
    await expect(service.notifyVerificationPendingModeration(params)).resolves.toBe(false);
  });

  it('tells the producer their verification passed, in their own language', async () => {
    await expect(
      service.notifyVerificationApproved({
        farmer: { email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
        farmName: 'Kakheti Farm',
      }),
    ).resolves.toBe(true);

    const sent = mail.send.mock.calls[0][0];
    expect(sent.to).toBe('farmer@example.com');
    expect(sent.subject).toContain('Верификация пройдена');
    expect(sent.text).toContain('Kakheti Farm');
    expect(sent.text).toContain('http://localhost:3000/ru/dashboard/farm');
  });

  it('translates the rejection reason and keeps the moderator comment verbatim', async () => {
    await service.notifyVerificationRejected({
      farmer: { email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
      farmName: 'Kakheti Farm',
      reasonCode: 'documentRejected',
      moderatorComment: 'Scan is unreadable',
    });

    const sent = mail.send.mock.calls[0][0];
    expect(sent.subject).toContain('Верификация отклонена');
    expect(sent.text).toContain('Модератор не принял документ для верификации.');
    expect(sent.text).toContain('Комментарий модератора: Scan is unreadable');
    // Internal wording must never reach the producer.
    expect(sent.text).not.toContain('documentRejected');
    expect(sent.text).not.toContain('Verification document rejected');
  });

  it('omits the comment block when a rejection has no moderator comment', async () => {
    await service.notifyVerificationRejected({
      farmer: { email: 'farmer@example.com', locale: 'en', displayName: 'Farmer' },
      farmName: 'Kakheti Farm',
      reasonCode: 'registryNotConfirmed',
      moderatorComment: null,
    });

    const sent = mail.send.mock.calls[0][0];
    expect(sent.text).toContain('The company registration could not be confirmed.');
    expect(sent.text).not.toContain('Moderator comment');
  });

  it('falls back to English for an unknown locale and an unknown reason', async () => {
    await service.notifyVerificationRejected({
      farmer: { email: 'farmer@example.com', locale: 'pt', displayName: 'Farmer' },
      farmName: 'Kakheti Farm',
      reasonCode: null,
      moderatorComment: null,
    });

    const sent = mail.send.mock.calls[0][0];
    expect(sent.subject).toBe('Verification not approved: Kakheti Farm');
    expect(sent.text).toContain('The verification requirements were not met.');
  });

  it('reports a failed decision email instead of throwing', async () => {
    mail.send.mockRejectedValueOnce(new Error('resend unavailable'));

    await expect(
      service.notifyVerificationApproved({
        farmer: { email: 'farmer@example.com', locale: 'en', displayName: 'Farmer' },
        farmName: 'Kakheti Farm',
      }),
    ).resolves.toBe(false);
  });

  it('builds password-reset links from WEB_PUBLIC_URL, not the request host', async () => {
    await service.notifyPasswordReset({
      email: 'farmer@example.com',
      locale: 'ka',
      displayName: 'Nino',
      rawToken: 'opaque-reset-token',
      expiresMinutes: 30,
    });

    const text = mail.send.mock.calls[0][0].text as string;
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'farmer@example.com',
        subject: expect.stringContaining('AgroBridge'),
      }),
    );
    expect(text).toContain('http://localhost:3000/ka/reset-password?token=opaque-reset-token');
    expect(text).toContain('30');
    expect(text).not.toContain('evil.example');
  });

  describe('purchase request lifecycle emails', () => {
    it('mails opted-in suppliers a new purchase request in their locale', async () => {
      await service.notifyNewPurchaseRequest({
        user: { id: 'f1', email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
        title: 'Blueberries',
        requestId: 'r1',
        buyerName: 'Buyer Ltd',
        category: 'berries',
        quantity: '1t',
        unit: 't',
      });

      expect(mail.send).toHaveBeenCalledTimes(1);
      const sent = mail.send.mock.calls[0][0];
      expect(sent.to).toBe('farmer@example.com');
      expect(sent.subject).toBe('Новый запрос на покупку: Blueberries');
      expect(sent.text).toContain('Buyer Ltd');
      expect(sent.text).toContain('1t t');
      expect(sent.text).toContain('http://localhost:3000/ru/requests/r1');
      expect(sent.text).toContain('http://localhost:3000/ru/account/settings#notifications');
    });

    it('mails the buyer when a quote arrives', async () => {
      await service.notifyPurchaseQuoteReceived({
        buyer: { id: 'b1', email: 'buyer@example.com', locale: 'en', displayName: 'Buyer Ltd' },
        farmName: 'Kakheti Farm',
        title: 'Blueberries',
        priceAmount: '12.50',
        currency: 'USD',
        requestId: 'r1',
      });

      const sent = mail.send.mock.calls[0][0];
      expect(sent.to).toBe('buyer@example.com');
      expect(sent.subject).toBe('New quote for Blueberries');
      expect(sent.text).toContain('Kakheti Farm');
      expect(sent.text).toContain('12.50 USD');
      expect(sent.text).toContain('http://localhost:3000/en/requests/r1');
    });

    it('mails the winning supplier that their quote was accepted', async () => {
      await service.notifyPurchaseQuoteAccepted({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'ka', displayName: 'ნინო' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        requestId: 'r1',
      });

      const sent = mail.send.mock.calls[0][0];
      expect(sent.to).toBe('farmer@example.com');
      expect(sent.subject).toContain('Blueberries');
      expect(sent.text).toContain('Buyer Ltd');
      expect(sent.text).toContain('http://localhost:3000/ka/requests/r1');
    });

    it('mails a losing supplier that their quote was not selected', async () => {
      await service.notifyPurchaseQuoteDeclined({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
      });

      const sent = mail.send.mock.calls[0][0];
      expect(sent.subject).toBe('Ваше предложение не выбрано: «Blueberries»');
      expect(sent.text).toContain('Buyer Ltd');
      expect(sent.text).toContain('http://localhost:3000/ru/dashboard/quotes');
      expect(sent.text).not.toContain('/requests');
    });

    it('uses the closed template, not the declined template, when a request is closed', async () => {
      await service.notifyPurchaseRequestWithdrawn({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        reason: 'closed',
      });

      const sent = mail.send.mock.calls[0][0];
      expect(sent.subject).toBe('Purchase request closed: Blueberries');
      expect(sent.text).toContain('closed the purchase request');
      expect(sent.text).not.toContain('did not select');
      expect(sent.text).toContain('http://localhost:3000/en/dashboard/quotes');
      expect(sent.text).not.toContain('/requests');
    });

    it('uses the cancelled template when a request is cancelled', async () => {
      await service.notifyPurchaseRequestWithdrawn({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        reason: 'cancelled',
      });

      const sent = mail.send.mock.calls[0][0];
      expect(sent.subject).toBe('Запрос на закупку отменён: «Blueberries»');
      expect(sent.text).toContain('отменил');
      expect(sent.text).toContain('http://localhost:3000/ru/dashboard/quotes');
      expect(sent.text).not.toContain('/requests');
    });

    it('does not throw when a purchase-request email cannot be delivered', async () => {
      mail.send.mockRejectedValueOnce(new Error('smtp down'));

      await expect(
        service.notifyPurchaseQuoteReceived({
          buyer: { id: 'b1', email: 'buyer@example.com', locale: 'en', displayName: 'Buyer Ltd' },
          farmName: 'Kakheti Farm',
          title: 'Blueberries',
          priceAmount: '12.50',
          currency: 'USD',
          requestId: 'r1',
        }),
      ).resolves.toBeUndefined();
    });

    it('keeps seller-affected lifecycle emails on My Quotes in en, ru and de', async () => {
      const farmer = {
        id: 'f1',
        email: 'farmer@example.com',
        displayName: 'Nino',
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
      };

      for (const locale of ['en', 'ru', 'de'] as const) {
        mail.send.mockClear();
        await service.notifyPurchaseQuoteDeclined({
          farmer: { id: farmer.id, email: farmer.email, locale, displayName: farmer.displayName },
          buyerName: farmer.buyerName,
          buyerDisplayName: farmer.buyerDisplayName,
          title: farmer.title,
        });
        expect(mail.send.mock.calls[0][0].text).toContain(
          `http://localhost:3000/${locale}/dashboard/quotes`,
        );
        expect(mail.send.mock.calls[0][0].text).not.toContain('/requests');

        mail.send.mockClear();
        await service.notifyPurchaseRequestWithdrawn({
          farmer: { id: farmer.id, email: farmer.email, locale, displayName: farmer.displayName },
          buyerName: farmer.buyerName,
          buyerDisplayName: farmer.buyerDisplayName,
          title: farmer.title,
          reason: 'closed',
        });
        expect(mail.send.mock.calls[0][0].text).toContain(
          `http://localhost:3000/${locale}/dashboard/quotes`,
        );
        expect(mail.send.mock.calls[0][0].text).not.toContain('/requests');

        mail.send.mockClear();
        await service.notifyPurchaseRequestWithdrawn({
          farmer: { id: farmer.id, email: farmer.email, locale, displayName: farmer.displayName },
          buyerName: farmer.buyerName,
          buyerDisplayName: farmer.buyerDisplayName,
          title: farmer.title,
          reason: 'cancelled',
        });
        expect(mail.send.mock.calls[0][0].text).toContain(
          `http://localhost:3000/${locale}/dashboard/quotes`,
        );
        expect(mail.send.mock.calls[0][0].text).not.toContain('/requests');
      }
    });

    it('still links public-board emails to the purchase request, not My Quotes', async () => {
      await service.notifyNewPurchaseRequest({
        user: { id: 'f1', email: 'farmer@example.com', locale: 'ka', displayName: 'ნინო' },
        title: 'Blueberries',
        requestId: 'r1',
        buyerName: 'Buyer Ltd',
        category: 'berries',
        quantity: '1t',
        unit: 't',
      });
      expect(mail.send.mock.calls[0][0].text).toContain('http://localhost:3000/ka/requests/r1');
      expect(mail.send.mock.calls[0][0].text).not.toContain('/dashboard/quotes');

      mail.send.mockClear();
      await service.notifyPurchaseQuoteReceived({
        buyer: { id: 'b1', email: 'buyer@example.com', locale: 'en', displayName: 'Buyer Ltd' },
        farmName: 'Kakheti Farm',
        title: 'Blueberries',
        priceAmount: '12.50',
        currency: 'USD',
        requestId: 'r1',
      });
      expect(mail.send.mock.calls[0][0].text).toContain('http://localhost:3000/en/requests/r1');
      expect(mail.send.mock.calls[0][0].text).not.toContain('/dashboard/quotes');

      mail.send.mockClear();
      await service.notifyPurchaseQuoteAccepted({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'ru', displayName: 'Нино' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        requestId: 'r1',
      });
      expect(mail.send.mock.calls[0][0].text).toContain('http://localhost:3000/ru/requests/r1');
      expect(mail.send.mock.calls[0][0].text).not.toContain('/dashboard/quotes');
    });

    it('mails the buyer once when a seller withdraws a quote, in en, ru and de', async () => {
      const subjects = {
        en: 'Quote withdrawn: Blueberries',
        ru: 'Предложение отозвано: «Blueberries»',
        de: 'Angebot zurückgezogen: Blueberries',
      } as const;

      for (const locale of ['en', 'ru', 'de'] as const) {
        mail.send.mockClear();
        userNotification.create.mockClear();
        await service.notifyPurchaseQuoteWithdrawn({
          buyer: {
            id: 'b1',
            email: 'buyer@example.com',
            locale,
            displayName: 'Buyer Ltd',
          },
          farmName: 'Kakheti Farm',
          title: 'Blueberries',
          requestId: 'r1',
        });

        expect(userNotification.create).toHaveBeenCalledTimes(1);
        expect(userNotification.create.mock.calls[0][0].data).toEqual(
          expect.objectContaining({
            userId: 'b1',
            type: 'purchaseQuoteWithdrawn',
            href: '/requests/r1',
          }),
        );
        expect(mail.send).toHaveBeenCalledTimes(1);
        const sent = mail.send.mock.calls[0][0];
        expect(sent.to).toBe('buyer@example.com');
        expect(sent.subject).toBe(subjects[locale]);
        expect(sent.text).toContain('Kakheti Farm');
        expect(sent.text).toContain(`http://localhost:3000/${locale}/requests/r1`);
        expect(sent.text).not.toContain('/dashboard/quotes');
        expect(sent.text).not.toContain('did not select');
        expect(sent.text).not.toContain('closed the purchase request');
      }
    });

    it('leaves Product RFQ emails on inbox/rfq destinations', async () => {
      await service.notifyRfqCreated({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        productTitle: 'Hazelnuts',
        quantity: '1',
        unit: 't',
        rfqId: 'rfq1',
      });
      expect(mail.send.mock.calls[0][0].text).toContain(
        'http://localhost:3000/en/dashboard/inbox/rfq1',
      );
      expect(mail.send.mock.calls[0][0].text).not.toContain('/requests/');

      mail.send.mockClear();
      await service.notifyRfqCancelled({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        productTitle: 'Hazelnuts',
      });
      expect(mail.send.mock.calls[0][0].text).toContain(
        'http://localhost:3000/en/dashboard/inbox',
      );
    });
  });

  describe('purchase request lifecycle in-app notifications', () => {
    function createdNotification() {
      expect(userNotification.create).toHaveBeenCalledTimes(1);
      return userNotification.create.mock.calls[0][0].data as {
        userId: string;
        type: string;
        productId: string | null;
        title: string;
        body: string;
        href: string;
      };
    }

    it('notifies only the buyer when a quote arrives', async () => {
      await service.notifyPurchaseQuoteReceived({
        buyer: { id: 'b1', email: 'buyer@secret.test', locale: 'en', displayName: 'Buyer Ltd' },
        farmName: 'Kakheti Farm',
        title: 'Blueberries',
        priceAmount: '12.50',
        currency: 'USD',
        requestId: 'r1',
      });

      expect(createdNotification()).toEqual({
        userId: 'b1',
        type: 'purchaseQuoteReceived',
        productId: null,
        title: 'New quote received',
        body: 'Kakheti Farm sent a quote for your purchase request “Blueberries”.',
        href: '/requests/r1',
      });
      expect(createdNotification().body).not.toContain('buyer@secret.test');
      expect(createdNotification().body).not.toContain('12.50');
    });

    it('notifies the winning seller on the request they may still open', async () => {
      await service.notifyPurchaseQuoteAccepted({
        farmer: { id: 'f1', email: 'farmer@secret.test', locale: 'en', displayName: 'Nino' },
        buyerName: 'buyer@secret.test',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        requestId: 'r1',
      });

      expect(createdNotification()).toEqual({
        userId: 'f1',
        type: 'purchaseQuoteAccepted',
        productId: null,
        title: 'Your quote was accepted',
        body: 'Buyer Ltd accepted your quote for the purchase request “Blueberries”.',
        href: '/requests/r1',
      });
      expect(createdNotification().body).not.toContain('buyer@secret.test');
      expect(createdNotification().body).not.toMatch(/completed|сделк/i);
    });

    it('sends declined sellers to My Quotes instead of the private request', async () => {
      await service.notifyPurchaseQuoteDeclined({
        farmer: { id: 'f2', email: 'loser@secret.test', locale: 'en', displayName: "Loser's Farm" },
        buyerName: 'buyer@secret.test',
        buyerDisplayName: null,
        title: 'Blueberries',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'f2',
          type: 'purchaseQuoteDeclined',
          productId: null,
          href: '/dashboard/quotes',
        }),
      );
      expect(createdNotification().body).toContain('A buyer');
      expect(createdNotification().body).not.toContain('buyer@secret.test');
      expect(mail.send.mock.calls[0][0].text).toContain(
        'http://localhost:3000/en/dashboard/quotes',
      );
    });

    it('keeps close and cancel copy distinct and seller-only', async () => {
      await service.notifyPurchaseRequestWithdrawn({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        reason: 'closed',
      });
      const closed = createdNotification();

      userNotification.create.mockClear();
      await service.notifyPurchaseRequestWithdrawn({
        farmer: { id: 'f1', email: 'farmer@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        reason: 'cancelled',
      });
      const cancelled = createdNotification();

      expect(closed).toEqual(
        expect.objectContaining({
          userId: 'f1',
          type: 'purchaseRequestClosed',
          productId: null,
          href: '/dashboard/quotes',
        }),
      );
      expect(cancelled).toEqual(
        expect.objectContaining({
          userId: 'f1',
          type: 'purchaseRequestCancelled',
          productId: null,
          href: '/dashboard/quotes',
        }),
      );
      expect(closed.body).not.toBe(cancelled.body);
      expect(closed.title).not.toBe(cancelled.title);
    });

    it('notifies only the buyer when a quote is withdrawn and emails the same request', async () => {
      await service.notifyPurchaseQuoteWithdrawn({
        buyer: { id: 'b1', email: 'buyer@secret.test', locale: 'en', displayName: 'Buyer Ltd' },
        farmName: 'Kakheti Farm',
        title: 'Blueberries',
        requestId: 'r1',
      });

      expect(createdNotification()).toEqual({
        userId: 'b1',
        type: 'purchaseQuoteWithdrawn',
        productId: null,
        title: 'A quote was withdrawn',
        body: 'Kakheti Farm withdrew a quote from your purchase request “Blueberries”.',
        href: '/requests/r1',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
      expect(mail.send.mock.calls[0][0].to).toBe('buyer@secret.test');
      expect(mail.send.mock.calls[0][0].subject).toBe('Quote withdrawn: Blueberries');
      expect(mail.send.mock.calls[0][0].text).toContain(
        'http://localhost:3000/en/requests/r1',
      );
      expect(mail.send.mock.calls[0][0].text).not.toContain('/dashboard/quotes');
      expect(mail.send.mock.calls[0][0].text).not.toMatch(/\/requests(?!\/r1)/);
    });

    it('lists only the current user\'s notifications', async () => {
      userNotification.findMany.mockResolvedValue([]);

      await service.listMine('user-1', 30);

      expect(userNotification.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
    });

    it('summarizes unread counts from the current user only', async () => {
      userNotification.groupBy.mockResolvedValue([
        { type: 'purchaseQuoteReceived', _count: { _all: 2 } },
        { type: 'purchaseQuoteWithdrawn', _count: { _all: 0 } },
        { type: 'purchaseQuoteAccepted', _count: { _all: 1 } },
        { type: 'purchaseQuoteDeclined', _count: { _all: 1 } },
        { type: 'purchaseRequestClosed', _count: { _all: 1 } },
        { type: 'purchaseRequestCancelled', _count: { _all: 1 } },
        { type: 'harvestAvailable', _count: { _all: 1 } },
      ]);

      await expect(service.unreadSummary('user-1')).resolves.toEqual({
        count: 7,
        totalUnread: 7,
        purchaseRequestsUnread: 2,
        quotesUnread: 4,
        pendingQuotesUnread: 3,
        acceptedQuotesUnread: 1,
      });
      expect(userNotification.groupBy).toHaveBeenCalledWith({
        by: ['type'],
        where: { userId: 'user-1', readAt: null },
        _count: { _all: true },
      });
    });

    it('does not count a seller-side event toward My Purchase Requests', async () => {
      userNotification.groupBy.mockResolvedValue([
        { type: 'purchaseQuoteAccepted', _count: { _all: 3 } },
      ]);

      await expect(service.unreadSummary('seller-1')).resolves.toEqual({
        count: 3,
        totalUnread: 3,
        purchaseRequestsUnread: 0,
        quotesUnread: 3,
        pendingQuotesUnread: 0,
        acceptedQuotesUnread: 3,
      });
    });

    it('does not count a buyer-side event toward My Quotes', async () => {
      userNotification.groupBy.mockResolvedValue([
        { type: 'purchaseQuoteReceived', _count: { _all: 2 } },
        { type: 'purchaseQuoteWithdrawn', _count: { _all: 1 } },
      ]);

      await expect(service.unreadSummary('buyer-1')).resolves.toEqual({
        count: 3,
        totalUnread: 3,
        purchaseRequestsUnread: 3,
        quotesUnread: 0,
        pendingQuotesUnread: 0,
        acceptedQuotesUnread: 0,
      });
    });

    it('excludes already-read rows from the unread query', async () => {
      userNotification.groupBy.mockResolvedValue([]);

      await service.unreadSummary('user-1');

      expect(userNotification.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', readAt: null },
        }),
      );
    });

    it('marks one notification read only for the owning user', async () => {
      userNotification.findFirst.mockResolvedValue(null);

      await expect(service.markRead('user-1', 'n-other')).resolves.toBeNull();
      expect(userNotification.update).not.toHaveBeenCalled();
    });

    it('marks matching unread types for the current user only', async () => {
      userNotification.updateMany.mockResolvedValue({ count: 2 });

      await expect(
        service.markTypesRead('user-1', ['purchaseQuoteReceived', 'purchaseQuoteWithdrawn']),
      ).resolves.toEqual({ updated: 2 });
      expect(userNotification.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          readAt: null,
          type: { in: ['purchaseQuoteReceived', 'purchaseQuoteWithdrawn'] },
        },
        data: { readAt: expect.any(Date) },
      });
    });

    it('ignores unknown types instead of marking another user or every row', async () => {
      await expect(service.markTypesRead('user-1', ['not-a-type'])).resolves.toEqual({
        updated: 0,
      });
      expect(userNotification.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('marketplace in-app coverage for missing events', () => {
    function createdNotification() {
      expect(userNotification.create).toHaveBeenCalledTimes(1);
      return userNotification.create.mock.calls[0][0].data as {
        userId: string;
        type: string;
        title: string;
        body: string;
        href: string;
      };
    }

    it('creates one unread in-app alert for a matching seller on a new purchase request', async () => {
      await service.notifyNewPurchaseRequest({
        user: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        title: 'Blueberries',
        requestId: 'r1',
        buyerName: 'Buyer Ltd',
        category: 'berries',
        quantity: '1t',
        unit: 't',
      });

      expect(createdNotification()).toEqual({
        userId: 'seller-1',
        type: 'newPurchaseRequest',
        productId: null,
        title: 'New purchase request',
        body: 'Buyer Ltd published the purchase request “Blueberries”.',
        href: '/requests/r1',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
      expect(mail.send.mock.calls[0][0].to).toBe('seller@example.com');
    });

    it('creates one unread in-app alert for the buyer when a product offer arrives', async () => {
      await service.notifyRfqOfferCreated({
        buyer: { id: 'buyer-1', email: 'buyer@example.com', locale: 'en', displayName: 'Buyer Ltd' },
        farmName: 'Kakheti Farm',
        productTitle: 'Hazelnuts',
        priceAmount: '12.50',
        currency: 'USD',
        rfqId: 'rfq1',
      });

      expect(createdNotification()).toEqual({
        userId: 'buyer-1',
        type: 'rfqOfferCreated',
        productId: null,
        title: 'New offer',
        body: 'Kakheti Farm sent an offer for “Hazelnuts”.',
        href: '/dashboard/rfqs/rfq1',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('creates one unread in-app alert for the seller when an offer is accepted', async () => {
      await service.notifyPurchaseQuoteAccepted({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'buyer@secret.test',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
        requestId: 'r1',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'seller-1',
          type: 'purchaseQuoteAccepted',
          href: '/requests/r1',
        }),
      );
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('creates the seller in-app alert when an offer is rejected', async () => {
      await service.notifyPurchaseQuoteDeclined({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        buyerName: 'Buyer Ltd',
        buyerDisplayName: 'Buyer Ltd',
        title: 'Blueberries',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'seller-1',
          type: 'purchaseQuoteDeclined',
          href: '/dashboard/quotes',
        }),
      );
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('creates one unread in-app alert for the chat recipient and keeps email', async () => {
      await service.notifyChatMessage({
        recipient: {
          id: 'buyer-1',
          email: 'buyer@example.com',
          locale: 'en',
          displayName: 'Buyer',
        },
        senderName: 'Nino',
        preview: 'Ready to ship',
        conversationId: 'c1',
      });

      expect(createdNotification()).toEqual({
        userId: 'buyer-1',
        type: 'chatMessage',
        productId: null,
        title: 'New message',
        body: 'Nino: Ready to ship',
        href: '/dashboard/chat/c1',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('keeps the in-app chat alert when the email is skipped for an active peer', async () => {
      await service.notifyChatMessage({
        recipient: {
          id: 'buyer-1',
          email: 'buyer@example.com',
          locale: 'en',
          displayName: 'Buyer',
        },
        senderName: 'Nino',
        preview: 'Ready to ship',
        conversationId: 'c1',
        deliverEmail: false,
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({ userId: 'buyer-1', type: 'chatMessage' }),
      );
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('writes localized in-app copy for every supported locale', async () => {
      const locales = ['en', 'ru', 'ka', 'de', 'fr', 'it', 'es'] as const;
      for (const locale of locales) {
        userNotification.create.mockClear();
        await service.notifyNewPurchaseRequest({
          user: { id: 'seller-1', email: 'seller@example.com', locale, displayName: 'Nino' },
          title: 'Blueberries',
          requestId: 'r1',
          buyerName: 'Buyer Ltd',
          category: 'berries',
          quantity: '1t',
          unit: 't',
        });
        const created = userNotification.create.mock.calls[0][0].data as {
          title: string;
          body: string;
        };
        expect(created.title.trim().length).toBeGreaterThan(0);
        expect(created.body).toContain('Buyer Ltd');
        expect(created.body).toContain('Blueberries');
        expect(created.body.toLowerCase()).not.toContain('котир');
        expect(created.title.toLowerCase()).not.toContain('quot');
      }
    });

    it('creates an unread product-approved alert for the seller and keeps email', async () => {
      await service.notifyProductApproved({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        productTitle: 'Hazelnuts',
        productId: 'p1',
      });

      expect(createdNotification()).toEqual({
        userId: 'seller-1',
        type: 'productApproved',
        productId: 'p1',
        title: 'Product approved',
        body: 'The listing “Hazelnuts” is now published.',
        href: '/products/p1',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
      expect(mail.send.mock.calls[0][0].to).toBe('seller@example.com');
    });

    it('includes the rejection note on a product-rejected alert', async () => {
      await service.notifyProductRejected({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'ru', displayName: 'Нино' },
        productTitle: 'Hazelnuts',
        productId: 'p1',
        note: 'Unclear photos',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'seller-1',
          type: 'productRejected',
          productId: 'p1',
          href: '/dashboard/products/p1/edit',
        }),
      );
      expect(userNotification.create.mock.calls[0][0].data.body).toContain('Unclear photos');
      expect(mail.send).toHaveBeenCalledTimes(1);
      expect(mail.send.mock.calls[0][0].text).toContain('Unclear photos');
    });

    it('does not persist an in-app row when the product recipient has no user id', async () => {
      await service.notifyProductApproved({
        farmer: { email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        productTitle: 'Hazelnuts',
        productId: 'p1',
      });
      expect(userNotification.create).not.toHaveBeenCalled();
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('creates a verification-approved alert for the producer', async () => {
      await service.notifyVerificationApproved({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        farmName: 'Kakheti Farm',
      });

      expect(createdNotification()).toEqual({
        userId: 'seller-1',
        type: 'verificationApproved',
        productId: null,
        title: 'Verification approved',
        body: '“Kakheti Farm” is now a verified producer.',
        href: '/dashboard/farm',
      });
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('translates the verification rejection reason and keeps the comment', async () => {
      await service.notifyVerificationRejected({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'ru', displayName: 'Нино' },
        farmName: 'Kakheti Farm',
        reasonCode: 'documentRejected',
        moderatorComment: 'Scan is unreadable',
      });

      const created = createdNotification();
      expect(created.type).toBe('verificationRejected');
      expect(created.href).toBe('/dashboard/farm');
      expect(created.body).toContain('Модератор не принял документ для верификации.');
      expect(created.body).toContain('Scan is unreadable');
      expect(created.body).not.toContain('documentRejected');
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('creates a farm-document rejection alert without email', async () => {
      await service.notifyFarmDocumentReviewed({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        documentTitle: 'ID card',
        approve: false,
        note: 'illegible scan',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'seller-1',
          type: 'farmDocumentRejected',
          href: '/dashboard/farm',
        }),
      );
      expect(userNotification.create.mock.calls[0][0].data.body).toContain('illegible scan');
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('creates a certificate approval alert for the product owner', async () => {
      await service.notifyProductCertificateReviewed({
        farmer: { id: 'seller-1', email: 'seller@example.com', locale: 'en', displayName: 'Nino' },
        certificateTitle: 'Organic',
        productTitle: 'Hazelnuts',
        productId: 'p1',
        approve: true,
        note: null,
      });

      expect(createdNotification()).toEqual({
        userId: 'seller-1',
        type: 'productCertificateApproved',
        productId: 'p1',
        title: 'Certificate approved',
        body: 'The certificate “Organic” for “Hazelnuts” was accepted.',
        href: '/dashboard/products/p1/edit',
      });
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('creates a moderated purchase-request alert for the buyer', async () => {
      await service.notifyPurchaseRequestModerated({
        buyer: { id: 'buyer-1', email: 'buyer@example.com', locale: 'en', displayName: 'Buyer' },
        title: 'Blueberries',
        note: 'Spam',
      });

      expect(createdNotification()).toEqual(
        expect.objectContaining({
          userId: 'buyer-1',
          type: 'purchaseRequestModerated',
          href: '/dashboard/purchase-requests',
        }),
      );
      expect(userNotification.create.mock.calls[0][0].data.body).toContain('Spam');
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('localizes admin-decision in-app copy for every supported locale', async () => {
      const locales = ['en', 'ru', 'ka', 'de', 'fr', 'it', 'es'] as const;
      for (const locale of locales) {
        userNotification.create.mockClear();
        await service.notifyProductRejected({
          farmer: { id: 'seller-1', email: 'seller@example.com', locale, displayName: 'Nino' },
          productTitle: 'Hazelnuts',
          productId: 'p1',
          note: 'Unclear photos',
        });
        const created = userNotification.create.mock.calls[0][0].data as {
          title: string;
          body: string;
        };
        expect(created.title.trim().length).toBeGreaterThan(0);
        expect(created.body).toContain('Hazelnuts');
        expect(created.body).toContain('Unclear photos');
      }
    });

    it('marks an unread notification read for the owner only', async () => {
      const existing = {
        id: 'n1',
        type: 'newPurchaseRequest',
        productId: null,
        title: 'New purchase request',
        body: 'Buyer Ltd published the purchase request “Blueberries”.',
        href: '/requests/r1',
        readAt: null,
        createdAt: new Date('2026-09-27T00:00:00.000Z'),
      };
      userNotification.findFirst.mockResolvedValue(existing);
      userNotification.update.mockResolvedValue({
        ...existing,
        readAt: new Date('2026-09-27T00:01:00.000Z'),
      });

      const updated = await service.markRead('seller-1', 'n1');

      expect(userNotification.findFirst).toHaveBeenCalledWith({
        where: { id: 'n1', userId: 'seller-1' },
      });
      expect(updated?.readAt).toBe('2026-09-27T00:01:00.000Z');
    });
  });

  describe('Notify Me event copy', () => {
    const HARVEST_WORDS = /harvest|урожа|მოსავ|ernte|récolte|cosecha|raccolt/i;
    const LOCALES = ['en', 'ru', 'ka', 'de', 'fr', 'es', 'it'] as const;
    const base = {
      productId: 'p1',
      farmName: 'Kakheti Farm',
      harvestStatus: 'available',
    };

    it.each(LOCALES)('%s uses availability wording for a supply listing', (locale) => {
      const rendered = service.renderHarvestWatchEvent({
        ...base,
        user: { email: 'buyer@example.com', locale, displayName: 'Buyer' },
        productTitle: 'Tractor',
        category: 'agriculturalMachinery',
        eventType: 'available',
      });
      expect(rendered.email.subject).toContain('Tractor');
      expect(rendered.email.subject).not.toMatch(HARVEST_WORDS);
      expect(rendered.email.text).not.toMatch(HARVEST_WORDS);
      expect(rendered.inApp.body).not.toMatch(HARVEST_WORDS);
      expect(rendered.inApp.type).toBe('harvestAvailable');
    });

    it('keeps harvest wording in the in-app note for crops and never sends anything', () => {
      const rendered = service.renderHarvestWatchEvent({
        ...base,
        user: { email: 'buyer@example.com', locale: 'en', displayName: 'Buyer' },
        productTitle: 'Tomatoes',
        category: 'vegetables',
        eventType: 'available',
      });
      expect(rendered.email).toEqual(
        expect.objectContaining({ to: 'buyer@example.com', subject: 'Tomatoes is available now' }),
      );
      expect(rendered.inApp.body).toBe('Kakheti Farm: harvest is now available.');
      expect(mail.send).not.toHaveBeenCalled();
      expect(userNotification.create).not.toHaveBeenCalled();
    });

    it.each([
      ['vegetables', 'Pre-orders open for the next harvest: Lot'],
      ['honey', 'Pre-orders open for the next batch: Lot'],
      ['seeds', 'Reservations open for the next planting season: Lot'],
      ['fertilizers', 'Pre-orders open for the next delivery: Lot'],
      ['wine', 'Pre-orders open: Lot'],
      ['other', 'Pre-orders open: Lot'],
      [null, 'Pre-orders open: Lot'],
    ])('pre-order subject for %s', (category, subject) => {
      const rendered = service.renderHarvestWatchEvent({
        ...base,
        user: { email: 'buyer@example.com', locale: 'en', displayName: 'Buyer' },
        productTitle: 'Lot',
        category,
        eventType: 'preorder',
      });
      expect(rendered.email.subject).toBe(subject);
      expect(rendered.inApp.type).toBe('harvestPreorderOpen');
    });
  });
});
