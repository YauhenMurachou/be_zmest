import sharp from 'sharp';
import { Profile } from '../types/profile.types';

export const createAvatar = async (input: Buffer): Promise<Profile['photos'] | null> => {
  try {
    const source = sharp(input, { limitInputPixels: 32_000_000 });
    const { format, pages } = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format) || (pages ?? 1) > 1) {
      return null;
    }

    // Orient before cropping and discard metadata and the original file.
    const large = await source.rotate().resize(384, 384).webp().toBuffer();
    const small = await sharp(large).resize(96, 96).webp().toBuffer();
    return {
      small: 'data:image/webp;base64,' + small.toString('base64'),
      large: 'data:image/webp;base64,' + large.toString('base64'),
    };
  } catch {
    // Invalid, truncated and oversized images can fail during decoding.
    return null;
  }
};
