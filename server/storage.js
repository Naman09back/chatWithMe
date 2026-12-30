import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export function s3Storage(Bucket, region) {
  const client = new S3Client({
    region,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return {
    async prepare(file) {
      const command = new PutObjectCommand({
        Bucket,
        Key: file._id,
        ContentLength: file.size,
        ContentType: file.type,
        IfNoneMatch: "*",
      });
      const url = await getSignedUrl(client, command, {
        expiresIn: 120,
        signableHeaders: new Set([
          "content-type",
          "content-length",
          "if-none-match",
        ]),
      });
      return {
        url,
        headers: { "Content-Type": file.type, "If-None-Match": "*" },
      };
    },
    async verified(file) {
      try {
        const result = await client.send(
          new HeadObjectCommand({ Bucket, Key: file._id }),
        );
        return (
          result.ContentLength === file.size && result.ContentType === file.type
        );
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) return false;
        throw error;
      }
    },
    async download(file, res) {
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: file._id,
          ResponseContentType: "application/octet-stream",
          ResponseContentDisposition:
            'attachment; filename="' + file.name + '"',
        }),
        { expiresIn: 60 },
      );
      res.redirect(url);
    },
  };
}
