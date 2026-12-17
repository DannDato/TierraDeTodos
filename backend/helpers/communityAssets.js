import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';

export const communityAssetUrl = (key) => {
  const base = process.env.R2_PUBLIC_URL || `${process.env.R2_ENDPOINT}/${process.env.R2_BUCKET}`;
  return `${base.replace(/\/$/, '')}/${key}`;
};

export const communityAssetFolder = (id) => `${process.env.R2_FOLDER || 'tdt-system'}/communities/${id}`;

export function isOwnedAsset(value, id, kind) {
  const prefix = communityAssetUrl(`${communityAssetFolder(id)}/${kind}_`);
  return typeof value === 'string' && value.startsWith(prefix) &&
    /^[a-f0-9-]+\.(?:png|webp|jpe?g|gif)$/i.test(value.slice(prefix.length));
}

export const deleteCommunityAsset = async (fileUrl, ownerId, kind) => {
  if (!isOwnedAsset(fileUrl, ownerId, kind)) return;

  try {
    const s3 = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY,
        secretAccessKey: process.env.R2_SECRET_KEY,
      },
    });

    const key = fileUrl.slice(communityAssetUrl('').length);

    await s3.send(new DeleteObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
    }));
  } catch (error) {
    console.error(`Error deleting S3 object (${fileUrl}):`, error.message);
  }
};

export function communityImageExtension({ mimetype, buffer }) {
  const startsWith = (signature) => buffer.subarray(0, signature.length / 2).equals(Buffer.from(signature, 'hex'));
  if (mimetype === 'image/png' && startsWith('89504e470d0a1a0a')) return 'png';
  if (mimetype === 'image/jpeg' && startsWith('ffd8ff')) return 'jpg';
  if (mimetype === 'image/gif' && (startsWith('474946383761') || startsWith('474946383961'))) return 'gif';
  if (mimetype === 'image/webp' && startsWith('52494646') && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
