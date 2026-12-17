'use client';

import type { HarvestStatus } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';
import { DeleteProductButton } from '@/components/DeleteProductButton';
import { Link, useRouter } from '@/i18n/navigation';
import { HARVEST_STATUS_FOCUS_HASH } from '@/lib/harvest-availability-focus';
import { chooseMenuPlacement } from '@/lib/menu-placement';

/** Panel offset from the trigger (0.3rem) plus a margin from the viewport edge. */
const MENU_GAP_PX = 13;

function placeMenu(menu: HTMLDetailsElement | null, panel: HTMLElement | null) {
  if (!menu?.open || !panel) {
    return;
  }
  const trigger = menu.getBoundingClientRect();
  menu.dataset.placement = chooseMenuPlacement({
    triggerTop: trigger.top,
    triggerBottom: trigger.bottom,
    menuHeight: panel.offsetHeight,
    viewportHeight: window.innerHeight,
    gap: MENU_GAP_PX,
  });
}

type Props = {
  productId: string;
  harvestStatus: HarvestStatus | null;
  /** Supplies and equipment use in-stock wording instead of harvest wording. */
  supply?: boolean;
};

export function MyProductCardActions({ productId, harvestStatus, supply = false }: Props) {
  const t = useTranslations('product');
  const router = useRouter();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const editHref = `/dashboard/products/${productId}/edit`;
  const availabilityHref = `${editHref}${HARVEST_STATUS_FOCUS_HASH}`;
  const showMarkSoldOut = harvestStatus !== 'soldOut';
  const showMarkAvailable = harvestStatus !== 'available';

  useEffect(() => {
    const onViewportChange = () => placeMenu(menuRef.current, panelRef.current);
    window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('scroll', onViewportChange, { capture: true });
      window.removeEventListener('resize', onViewportChange);
    };
  }, []);

  function onTriggerClick(event: MouseEvent<HTMLElement>) {
    const menu = menuRef.current;
    if (!menu || menu.open) {
      return;
    }
    // Open and place in the same frame so the menu never flashes on the wrong side.
    event.preventDefault();
    menu.open = true;
    setMenuOpen(true);
    placeMenu(menu, panelRef.current);
  }

  function onMenuToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    const open = event.currentTarget.open;
    setMenuOpen(open);
    if (open) {
      placeMenu(event.currentTarget, panelRef.current);
    }
  }

  function closeMenu() {
    menuRef.current?.removeAttribute('open');
    setMenuOpen(false);
  }

  async function setStatus(harvestStatus: 'soldOut' | 'available') {
    closeMenu();
    setPending(true);
    try {
      const response = await fetch(`/api/products/${productId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ harvestStatus }),
      });
      if (!response.ok) {
        window.alert(t('genericError'));
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function onMarkSoldOut() {
    if (!window.confirm(t(supply ? 'markSoldOutConfirmSupply' : 'markSoldOutConfirm'))) {
      return;
    }
    await setStatus('soldOut');
  }

  return (
    <div className={`product-list__actions${menuOpen ? ' product-list__actions--menu-open' : ''}`}>
      <Link
        className="button button--primary product-list__action--primary"
        href={availabilityHref}
      >
        {t('updateAvailability')}
      </Link>
      <details ref={menuRef} className="mine-card-menu" onToggle={onMenuToggle}>
        <summary
          className="button button--ghost mine-card-menu__trigger"
          aria-label={t('moreActions')}
          aria-haspopup="menu"
          onClick={onTriggerClick}
        >
          <span aria-hidden="true">⋯</span>
        </summary>
        <div
          ref={panelRef}
          className="mine-card-menu__panel"
          role="menu"
          aria-label={t('moreActions')}
        >
          <Link className="mine-card-menu__item" href={editHref} role="menuitem" onClick={closeMenu}>
            {t('edit')}
          </Link>
          {showMarkSoldOut ? (
            <button
              className="mine-card-menu__item"
              type="button"
              role="menuitem"
              onClick={onMarkSoldOut}
              disabled={pending}
            >
              {pending ? t('pleaseWait') : t('markSoldOut')}
            </button>
          ) : null}
          {showMarkAvailable ? (
            <button
              className="mine-card-menu__item"
              type="button"
              role="menuitem"
              onClick={() => {
                void setStatus('available');
              }}
              disabled={pending}
            >
              {pending ? t('pleaseWait') : t('markAvailable')}
            </button>
          ) : null}
          <DeleteProductButton
            productId={productId}
            className="mine-card-menu__item mine-card-menu__item--danger"
          />
        </div>
      </details>
    </div>
  );
}
