import {
  DeleteObjectCommand,
  GetObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export function createObjectStore({ bucket, endpoint, region, credentials }) {
  const client = new S3Client({
    endpoint,
    region,
    credentials,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  return {
    async get(key) {
      try {
        const object = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: key })
        );
        return {
          bytes: await object.Body.transformToByteArray(),
          etag: object.ETag,
          type: object.ContentType,
        };
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) return null;
        throw error;
      }
    },
    async put(key, bytes, { etag, type = 'application/octet-stream' } = {}) {
      try {
        const result = await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: bytes,
            ContentType: type,
            ...(etag === null ? { IfNoneMatch: '*' } : { IfMatch: etag }),
          })
        );
        return result.ETag;
      } catch (error) {
        if ([409, 412].includes(error.$metadata?.httpStatusCode)) return null;
        throw error;
      }
    },
    async *list(prefix) {
      for await (const page of paginateListObjectsV2(
        { client },
        { Bucket: bucket, Prefix: prefix }
      )) {
        for (const item of page.Contents ?? []) {
          yield { key: item.Key, size: item.Size, etag: item.ETag };
        }
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
