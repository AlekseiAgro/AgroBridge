'use client';

import { useTranslations } from 'next-intl';
import { getAvatarImageAlt } from '@/lib/image-alt';
import { toPublicMediaUrl } from '@/lib/product-image';

type Props = {
  name: string | null | undefined;
  avatarUrl?: string | null;
  size?: 'sm' | 'md';
  /** True when the person's name is already visible beside the avatar. */
  decorative?: boolean;
};

export function ChatAvatar({ name, avatarUrl, size = 'sm', decorative = true }: Props) {
  const t = useTranslations('profile');
  const displayName = name?.trim() || '';
  const initial = (displayName.charAt(0) || '?').toUpperCase();
  const alt = getAvatarImageAlt({
    displayName,
    nameAnnouncedNearby: decorative,
    profilePhotoLabel: t('avatarAlt', { name: displayName || t('anonymous') }),
  });

  return (
    <span
      className={size === 'md' ? 'chat-avatar chat-avatar--md' : 'chat-avatar'}
      aria-hidden={decorative || !avatarUrl ? true : undefined}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toPublicMediaUrl(avatarUrl)} alt={alt} />
      ) : (
        <span className="chat-avatar__initial">{initial}</span>
      )}
    </span>
  );
}
