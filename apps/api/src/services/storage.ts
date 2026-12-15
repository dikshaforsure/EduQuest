import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../env.js";
import { logger } from "../logger.js";

/**
 * Uploaded files. With S3_BUCKET set they live in an S3-compatible bucket (MinIO locally, R2 or S3 in
 * production) and are opened through short-lived signed URLs. Without it they stay in UPLOAD_DIR.
 * Keys look like "documents/<schoolId>/<uuid>.pdf". Rows from before Phase 2.4 hold an absolute local
 * path, which is always read from disk.
 */
const s3 = env.S3_BUCKET
  ? new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: true, // MinIO and most S3-compatible stores need bucket-in-path URLs
      credentials: env.S3_ACCESS_KEY && env.S3_SECRET_KEY ? { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY } : undefined,
    })
  : null;
const Bucket = env.S3_BUCKET ?? "";

export const storageKind = s3 ? "s3" : "local";
const onDisk = (key: string) => !s3 || path.isAbsolute(key);
export const localPath = (key: string) => (path.isAbsolute(key) ? key : path.join(path.resolve(env.UPLOAD_DIR), key));

export async function putObject(key: string, body: Buffer, contentType: string) {
  if (onDisk(key)) {
    await mkdir(path.dirname(localPath(key)), { recursive: true });
    await writeFile(localPath(key), body);
  } else {
    await s3!.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
  }
}

export async function getObject(key: string): Promise<Uint8Array> {
  if (onDisk(key)) return new Uint8Array(await readFile(localPath(key)));
  const res = await s3!.send(new GetObjectCommand({ Bucket, Key: key }));
  return res.Body!.transformToByteArray();
}

export async function deleteObject(key: string) {
  if (onDisk(key)) await unlink(localPath(key)).catch(() => undefined);
  else await s3!.send(new DeleteObjectCommand({ Bucket, Key: key }));
}

/** A 5-minute link the browser can open directly, or null when the file is on local disk (stream it instead). */
export async function signedUrl(key: string, contentType: string): Promise<string | null> {
  if (onDisk(key)) return null;
  return getSignedUrl(s3!, new GetObjectCommand({ Bucket, Key: key, ResponseContentType: contentType, ResponseContentDisposition: "inline" }), {
    expiresIn: 300,
  });
}

/** Creates the bucket on first run (MinIO starts empty). Buckets are private by default. */
export async function ensureBucket() {
  if (!s3) return;
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket })).catch((err) => logger.warn({ err, bucket: Bucket }, "could not create storage bucket"));
  }
}
