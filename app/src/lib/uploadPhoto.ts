import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { PHOTO_RULES, assessPhoto } from '../../../api/src/photoQuality';
import { blurVariance } from './blurCheck';

export type PreparedPhoto =
  | { ok: true; dataUrl: string; width: number; height: number; byteSize: number }
  | { ok: false; reason: string };

export async function prepareFarmerPhoto(): Promise<PreparedPhoto> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'photo access is off. stock photo kept.' };
  }
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled || !picked.assets[0]) return { ok: false, reason: '' };
  const asset = picked.assets[0];
  let byteSize = asset.fileSize || 0;
  if (!byteSize) {
    try {
      const response = await fetch(asset.uri);
      byteSize = (await response.blob()).size;
    } catch {
      return { ok: false, reason: 'could not read the photo size. stock photo kept.' };
    }
  }
  const mime = String(asset.mimeType || '').toLowerCase();
  const name = String(asset.fileName || asset.uri || '').toLowerCase();
  const heic = mime.includes('heic') || mime.includes('heif') || name.endsWith('.heic') || name.endsWith('.heif');
  if (Platform.OS === 'web') {
    try {
      const jpeg = await webJpeg(asset.uri, asset.width, asset.height);
      if (jpeg) return finishPrepared(jpeg, asset.uri);
    } catch {
      if (heic) return { ok: false, reason: 'that iphone photo did not convert. try again, or pick a jpeg. stock photo kept.' };
    }
  }
  const check = assessPhoto({ width: asset.width, height: asset.height, byteSize });
  if (!check.ok) return { ok: false, reason: check.reason };
  const blur = await blurVariance(asset.uri);
  if (blur !== null && blur < PHOTO_RULES.blurVarianceMin) {
    return { ok: false, reason: 'looks blurry. stock photo kept.' };
  }
  const long = Math.max(asset.width, asset.height);
  const actions = long > 1400
    ? [asset.width >= asset.height ? { resize: { width: 1400 } } : { resize: { height: 1400 } }]
    : [];
  try {
    const saved = await manipulateAsync(asset.uri, actions, {
      compress: 0.75,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (!saved.base64) return { ok: false, reason: 'could not prepare the photo. stock photo kept.' };
    const dataUrl = `data:image/jpeg;base64,${saved.base64}`;
    if (dataUrl.length > PHOTO_RULES.maxStoredChars) {
      return { ok: false, reason: 'that photo is too heavy to store in this preview. stock photo kept.' };
    }
    return { ok: true, dataUrl, width: saved.width || asset.width, height: saved.height || asset.height, byteSize };
  } catch {
    return { ok: false, reason: heic ? 'that iphone photo did not convert. try again, or pick a jpeg. stock photo kept.' : 'could not prepare the photo. stock photo kept.' };
  }
}

async function finishPrepared(jpeg: { dataUrl: string; width: number; height: number; byteSize: number }, previewUri: string): Promise<PreparedPhoto> {
  const check = assessPhoto(jpeg);
  if (!check.ok) return { ok: false, reason: check.reason };
  const blur = await blurVariance(previewUri);
  if (blur !== null && blur < PHOTO_RULES.blurVarianceMin) {
    return { ok: false, reason: 'looks blurry. stock photo kept.' };
  }
  if (jpeg.dataUrl.length > PHOTO_RULES.maxStoredChars) {
    return { ok: false, reason: 'that photo is too heavy to store in this preview. stock photo kept.' };
  }
  return { ok: true, ...jpeg };
}

/** Safari can draw an iPhone HEIC into a canvas. Shrink it to a jpeg the page can show. */
async function webJpeg(uri: string, width: number, height: number): Promise<{ dataUrl: string; width: number; height: number; byteSize: number } | null> {
  if (typeof document === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('photo'));
    img.src = uri;
  });
  const naturalW = img.naturalWidth || width;
  const naturalH = img.naturalHeight || height;
  const long = Math.max(naturalW, naturalH);
  const scale = long > 1400 ? 1400 / long : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalW * scale));
  canvas.height = Math.max(1, Math.round(naturalH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let quality = 0.82;
  let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  while (blob && blob.size * 1.4 > PHOTO_RULES.maxStoredChars && quality > 0.5) {
    quality = Math.round((quality - 0.1) * 10) / 10;
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  }
  if (!blob) return null;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('photo'));
    reader.readAsDataURL(blob);
  });
  return { dataUrl, width: canvas.width, height: canvas.height, byteSize: blob.size };
}
