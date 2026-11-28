import { useEffect, useState } from 'react';

import type { PhotoRef } from '../domain/photo';
import { useApp } from './AppContext';

/** A signed link for one photo, or null while loading or when it cannot be opened. */
export function useSignedUrl(photo: PhotoRef): string | null {
  const { photos } = useApp();
  const [url, setUrl] = useState<{ key: string; value: string | null } | null>(null);
  const key = `${photo.bucket}/${photo.path}`;

  useEffect(() => {
    let active = true;
    void photos.photoUrl({ bucket: photo.bucket, path: photo.path }).then((result) => {
      if (active) setUrl({ key, value: result.ok ? result.value : null });
    });
    return () => {
      active = false;
    };
  }, [photos, photo.bucket, photo.path, key]);

  return url?.key === key ? url.value : null;
}
