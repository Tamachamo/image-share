import { S3Client, HeadObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import ZoomableImage from '@/components/ZoomableImage';

export const runtime = 'edge';

async function resolveImages(id: string): Promise<string[]> {
  try {
    const S3 = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });

    const head = await S3.send(new HeadObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: id,
    }));

    if (head.ContentType?.includes('application/json')) {
      const obj = await S3.send(new GetObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: id,
      }));
      const text = await obj.Body?.transformToString();
      if (text) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed.ids) && parsed.ids.length > 0) {
          return parsed.ids.map((imgId: string) => `/api/image/${imgId}`);
        }
      }
    }
  } catch {
    // 取得失敗時は単体画像として表示
  }
  return [`/api/image/${id}`];
}

export default async function ViewerPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const images = await resolveImages(params.id);

  return (
    <div className="min-h-screen bg-[#222] overflow-hidden m-0 p-0">
      <ZoomableImage images={images} alt="共有マップ" />
    </div>
  );
}
